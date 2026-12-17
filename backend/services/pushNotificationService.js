import DeviceToken from '../models/DeviceToken.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';

const RECEIPT_CHECK_DELAY = 15 * 60 * 1000;
const RECEIPT_CHECK_INTERVAL = 5 * 60 * 1000;

let receiptTimer = null;

export const sendPushNotification = async ({
  userId,
  title,
  body,
  category = 'general',
  data = {},
}) => {
  let notification;

  try {
    const preferences = await NotificationPreference.findOne({
      user: userId,
    });

    if (
      preferences &&
      Object.prototype.hasOwnProperty.call(preferences.toObject(), category) &&
      preferences[category] === false
    ) {
      return {
        success: true,
        skipped: true,
        message: 'This notification category is disabled.',
      };
    }

    const devices = await DeviceToken.find({
      user: userId,
      isActive: true,
    });

    if (devices.length === 0) {
      return {
        success: false,
        message: 'No active push notification devices found.',
      };
    }

    notification = await Notification.create({
      user: userId,
      title,
      body,
      category,
      data,
      status: 'queued',
    });

    const messages = devices.map((device) => ({
      to: device.expoPushToken,
      sound: 'default',
      title,
      body,
      data,
      priority: 'high',
      channelId: 'default',
    }));

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      throw new Error(`Expo Push API returned HTTP ${response.status}.`);
    }

    const result = await response.json();

    if (result.errors?.length) {
      throw new Error(
        result.errors.map((item) => item.message).join(', ')
      );
    }

    const tickets = Array.isArray(result.data)
      ? result.data
      : [result.data];

    let successful = 0;
    let failed = 0;
    const invalidTokenIds = [];

    for (let index = 0; index < tickets.length; index += 1) {
      const ticket = tickets[index];
      const device = devices[index];

      if (ticket?.status === 'ok' && ticket.id) {
        successful += 1;

        notification.expoReceipts.push({
          ticketId: ticket.id,
          deviceToken: device._id,
          status: 'pending',
        });

        if (!notification.expoTicketId) {
          notification.expoTicketId = ticket.id;
        }
      } else {
        failed += 1;

        const errorCode = ticket?.details?.error;

        if (errorCode === 'DeviceNotRegistered') {
          invalidTokenIds.push(device._id);
        }
      }
    }

    if (invalidTokenIds.length > 0) {
      await DeviceToken.updateMany(
        { _id: { $in: invalidTokenIds } },
        { $set: { isActive: false } }
      );
    }

    notification.status = successful > 0 ? 'sent' : 'failed';

    notification.sentAt = successful > 0 ? new Date() : null;

    if (failed > 0) {
      notification.errorMessage =
        `${failed} device notification(s) failed during sending.`;
    }

    await notification.save();

    return {
      success: successful > 0,
      sent: successful,
      failed,
      message: 'Notification sending process completed.',
    };
  } catch (error) {
    console.error('Push Notification Error:', error);

    if (notification) {
      notification.status = 'failed';
      notification.errorMessage = error.message;
      await notification.save();
    }

    return {
      success: false,
      message: error.message,
    };
  }
};

// Check Expo delivery receipts.
export const checkExpoPushReceipts = async () => {
  try {
    const eligibleTime = new Date(
      Date.now() - RECEIPT_CHECK_DELAY
    );

    const notifications = await Notification.find({
      status: 'sent',
      sentAt: { $lte: eligibleTime },
      'expoReceipts.status': 'pending',
    });

    for (const notification of notifications) {
      try {
        const pendingReceipts = notification.expoReceipts.filter(
          (receipt) => receipt.status === 'pending'
        );

        const ticketIds = pendingReceipts.map(
          (receipt) => receipt.ticketId
        );

        if (ticketIds.length === 0) {
          continue;
        }

        // Expo accepts up to 1,000 receipt IDs per request.
        for (let index = 0; index < ticketIds.length; index += 1000) {
          const batch = ticketIds.slice(index, index + 1000);

          const response = await fetch(EXPO_RECEIPTS_URL, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Accept-Encoding': 'gzip, deflate',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ids: batch }),
          });

          if (!response.ok) {
            throw new Error(
              `Expo Receipt API returned HTTP ${response.status}.`
            );
          }

          const result = await response.json();
          const receipts = result.data || {};

          for (const ticketId of batch) {
            const receiptData = receipts[ticketId];

            if (!receiptData) {
              continue;
            }

            const savedReceipt = notification.expoReceipts.find(
              (item) => item.ticketId === ticketId
            );

            if (!savedReceipt) {
              continue;
            }

            savedReceipt.checkedAt = new Date();

            if (receiptData.status === 'ok') {
              savedReceipt.status = 'delivered';
            } else {
              savedReceipt.status = 'failed';

              const errorCode = receiptData.details?.error;

              savedReceipt.errorMessage =
                receiptData.message || errorCode || 'Delivery failed.';

              if (errorCode === 'DeviceNotRegistered') {
                if (savedReceipt.deviceToken) {
                  await DeviceToken.updateOne(
                    { _id: savedReceipt.deviceToken },
                    { $set: { isActive: false } }
                  );
                }
              }
            }
          }
        }

        const receiptStatuses = notification.expoReceipts.map(
          (receipt) => receipt.status
        );

        const hasPending = receiptStatuses.includes('pending');
        const hasDelivered = receiptStatuses.includes('delivered');
        const hasFailed = receiptStatuses.includes('failed');

        if (!hasPending) {
          notification.status = hasDelivered ? 'delivered' : 'failed';

          if (hasDelivered) {
            notification.deliveredAt = new Date();
          }

          if (hasFailed && !hasDelivered) {
            notification.errorMessage =
              'All device delivery receipts reported failure.';
          } else if (hasFailed && hasDelivered) {
            notification.errorMessage =
              'Some devices received the notification, but others failed.';
          }
        }

        await notification.save();
      } catch (notificationError) {
        console.error(
          `Receipt check failed for notification ${notification._id}:`,
          notificationError
        );
      }
    }

    console.log(
      `Expo receipt check completed. Checked ${notifications.length} notification(s).`
    );
  } catch (error) {
    console.error('Expo receipt checking service error:', error);
  }
};

// Start automatic receipt checking.
export const startExpoReceiptScheduler = () => {
  if (receiptTimer) {
    console.log('Expo receipt scheduler is already running.');
    return;
  }

  console.log('Expo receipt scheduler started.');

  receiptTimer = setInterval(
    checkExpoPushReceipts,
    RECEIPT_CHECK_INTERVAL
  );
};

// Stop automatic receipt checking.
export const stopExpoReceiptScheduler = () => {
  if (receiptTimer) {
    clearInterval(receiptTimer);
    receiptTimer = null;
    console.log('Expo receipt scheduler stopped.');
  }
};