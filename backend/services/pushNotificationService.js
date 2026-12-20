import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webPush = require('web-push');

import DeviceToken from '../models/DeviceToken.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';
import WebPushSubscription from '../models/WebPushSubscription.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';

const RECEIPT_CHECK_DELAY = 15 * 60 * 1000;
const RECEIPT_CHECK_INTERVAL = 5 * 60 * 1000;

let receiptTimer = null;
let webPushConfigured = false;

// Configure Chrome Web Push.
const configureWebPush = () => {
  if (webPushConfigured) {
    return true;
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;

  if (!publicKey || !privateKey || !subject) {
    return false;
  }

  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
    webPushConfigured = true;
    return true;
  } catch (error) {
    console.error('Web Push configuration error:', error);
    return false;
  }
};

// Send notifications to Android, iOS and Chrome.
export const sendPushNotification = async ({
  userId,
  title,
  body,
  category = 'general',
  data = {},
}) => {
  let notification;

  try {
    // Check notification preferences.
    const preferences = await NotificationPreference.findOne({
      user: userId,
    });

    if (
      preferences &&
      Object.prototype.hasOwnProperty.call(
        preferences.toObject(),
        category
      ) &&
      preferences[category] === false
    ) {
      return {
        success: true,
        skipped: true,
        message: 'This notification category is disabled.',
      };
    }

    // Find active mobile devices and browser subscriptions.
    const [devices, browserSubscriptions] = await Promise.all([
      DeviceToken.find({
        user: userId,
        isActive: true,
      }),

      WebPushSubscription.find({
        user: userId,
        isActive: true,
      }),
    ]);

    if (
      devices.length === 0 &&
      browserSubscriptions.length === 0
    ) {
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

    let expoSuccessful = 0;
    let expoFailed = 0;
    let webSuccessful = 0;
    let webFailed = 0;

    const errors = [];
    const invalidTokenIds = [];

    // -------------------------------------------------
    // 1. ANDROID AND IOS EXPO NOTIFICATIONS
    // -------------------------------------------------

    if (devices.length > 0) {
      try {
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
          throw new Error(
            `Expo Push API returned HTTP ${response.status}.`
          );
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

        for (let index = 0; index < tickets.length; index += 1) {
          const ticket = tickets[index];
          const device = devices[index];

          if (ticket?.status === 'ok' && ticket.id) {
            expoSuccessful += 1;

            notification.expoReceipts.push({
              ticketId: ticket.id,
              deviceToken: device._id,
              status: 'pending',
            });

            if (!notification.expoTicketId) {
              notification.expoTicketId = ticket.id;
            }
          } else {
            expoFailed += 1;

            const errorCode = ticket?.details?.error;

            if (errorCode === 'DeviceNotRegistered') {
              invalidTokenIds.push(device._id);
            }
          }
        }
      } catch (error) {
        expoFailed += devices.length;
        errors.push(`Expo: ${error.message}`);

        console.error('Expo notification sending error:', error);
      }
    }

    // Deactivate invalid Expo tokens.
    if (invalidTokenIds.length > 0) {
      await DeviceToken.updateMany(
        { _id: { $in: invalidTokenIds } },
        { $set: { isActive: false } }
      );
    }

    // -------------------------------------------------
    // 2. CHROME WEB PUSH NOTIFICATIONS
    // -------------------------------------------------

    if (browserSubscriptions.length > 0) {
      if (!configureWebPush()) {
        webFailed = browserSubscriptions.length;
        errors.push('Chrome Web Push is not configured.');
      } else {
        const results = await Promise.allSettled(
          browserSubscriptions.map(async (subscription) => {
            const payload = JSON.stringify({
              title,
              body,
              data,
              tag: `fashionkart-${notification._id}`,
            });

            try {
              await webPush.sendNotification(
                {
                  endpoint: subscription.endpoint,
                  keys: subscription.keys,
                },
                payload
              );

              subscription.lastUsedAt = new Date();
              await subscription.save();

              return true;
            } catch (error) {
              // 404 and 410 mean the browser subscription expired.
              if (error.statusCode === 404 || error.statusCode === 410) {
                await WebPushSubscription.updateOne(
                  { _id: subscription._id },
                  { $set: { isActive: false } }
                );
              }

              throw error;
            }
          })
        );

        for (const result of results) {
          if (result.status === 'fulfilled') {
            webSuccessful += 1;
          } else {
            webFailed += 1;
            errors.push(`Chrome: ${result.reason?.message || 'Delivery failed.'}`);
          }
        }
      }
    }

    // -------------------------------------------------
    // 3. SAVE COMBINED NOTIFICATION STATUS
    // -------------------------------------------------

    const totalSuccessful = expoSuccessful + webSuccessful;
    const totalFailed = expoFailed + webFailed;

    notification.status =
      totalSuccessful > 0 ? 'sent' : 'failed';

    notification.sentAt =
      totalSuccessful > 0 ? new Date() : null;

    if (errors.length > 0) {
      notification.errorMessage = errors.join(' | ');
    } else if (totalFailed > 0) {
      notification.errorMessage =
        `${totalFailed} notification delivery attempt(s) failed.`;
    }

    await notification.save();

    return {
      success: totalSuccessful > 0,
      expoSent: expoSuccessful,
      expoFailed,
      webSent: webSuccessful,
      webFailed,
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

// -------------------------------------------------
// CHECK EXPO DELIVERY RECEIPTS
// -------------------------------------------------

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