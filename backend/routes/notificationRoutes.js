import express from 'express';

import adminMiddleware from '../middleware/adminMiddleware.js';
import authMiddleware from '../middleware/authMiddleware.js';

import DeviceToken from '../models/DeviceToken.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';
import WebPushSubscription from '../models/WebPushSubscription.js';

import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

router.use(authMiddleware);

const categories = [
  'order',
  'payment',
  'shipping',
  'delivery',
  'price_drop',
  'back_in_stock',
  'promotion',
  'abandoned_cart',
];

// Get VAPID public key for Chrome browser registration.
router.get('/web-push/public-key', (req, res) => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;

  if (!publicKey) {
    return res.status(503).json({
      success: false,
      message: 'Browser notifications are not configured.',
    });
  }

  return res.json({
    success: true,
    publicKey,
  });
});

// Register a Chrome browser subscription.
router.post('/web-push/subscribe', async (req, res) => {
  try {
    const { endpoint, keys } = req.body;

    if (
      typeof endpoint !== 'string' ||
      !endpoint.startsWith('https://') ||
      !keys ||
      typeof keys.p256dh !== 'string' ||
      typeof keys.auth !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid browser push subscription.',
      });
    }

    const subscription = await WebPushSubscription.findOneAndUpdate(
      { endpoint },
      {
        user: req.user.id,
        endpoint,
        keys: {
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
        isActive: true,
        lastUsedAt: new Date(),
      },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.json({
      success: true,
      message: 'Browser notifications enabled successfully.',
      subscription: {
        id: subscription._id,
        isActive: subscription.isActive,
      },
    });
  } catch (error) {
    console.error('Browser subscription registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to register browser notifications.',
    });
  }
});

// Remove a Chrome browser subscription.
router.delete('/web-push/unsubscribe', async (req, res) => {
  try {
    const { endpoint } = req.body;

    if (!endpoint) {
      return res.status(400).json({
        success: false,
        message: 'Browser subscription endpoint is required.',
      });
    }

    await WebPushSubscription.findOneAndUpdate(
      {
        user: req.user.id,
        endpoint,
      },
      {
        isActive: false,
      }
    );

    return res.json({
      success: true,
      message: 'Browser notifications disabled successfully.',
    });
  } catch (error) {
    console.error('Browser subscription removal error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to disable browser notifications.',
    });
  }
});

// Register a mobile device.
router.post('/register-device', async (req, res) => {
  try {
    const { expoPushToken, platform, deviceName } = req.body;

    if (
      !expoPushToken ||
      !/^Expo(nent)?PushToken\[[^\]]+\]$/.test(expoPushToken)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Expo push token.',
      });
    }

    if (!['android', 'ios'].includes(platform)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid device platform.',
      });
    }

    const device = await DeviceToken.findOneAndUpdate(
      { expoPushToken },
      {
        user: req.user.id,
        expoPushToken,
        platform,
        deviceName: deviceName || '',
        isActive: true,
        lastUsedAt: new Date(),
      },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
      }
    );

    return res.json({
      success: true,
      message: 'Device registered successfully.',
      device,
    });
  } catch (error) {
    console.error('Device registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to register device.',
    });
  }
});

// Remove or deactivate a mobile device.
router.delete('/remove-device', async (req, res) => {
  try {
    const { expoPushToken } = req.body;

    if (!expoPushToken) {
      return res.status(400).json({
        success: false,
        message: 'Push token is required.',
      });
    }

    await DeviceToken.findOneAndUpdate(
      {
        user: req.user.id,
        expoPushToken,
      },
      {
        isActive: false,
      }
    );

    return res.json({
      success: true,
      message: 'Device deactivated successfully.',
    });
  } catch (error) {
    console.error('Device removal error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to remove device.',
    });
  }
});

// Get notification preferences.
router.get('/preferences', async (req, res) => {
  try {
    let preferences = await NotificationPreference.findOne({
      user: req.user.id,
    });

    if (!preferences) {
      preferences = await NotificationPreference.create({
        user: req.user.id,
      });
    }

    return res.json({
      success: true,
      preferences,
    });
  } catch (error) {
    console.error('Fetch preferences error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch notification preferences.',
    });
  }
});

// Update notification preferences.
router.put('/preferences', async (req, res) => {
  try {
    const updates = {};

    for (const category of categories) {
      if (typeof req.body[category] === 'boolean') {
        updates[category] = req.body[category];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid preferences provided.',
      });
    }

    const preferences = await NotificationPreference.findOneAndUpdate(
      { user: req.user.id },
      {
        $set: updates,
      },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.json({
      success: true,
      message: 'Notification preferences updated.',
      preferences,
    });
  } catch (error) {
    console.error('Update preferences error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update notification preferences.',
    });
  }
});

// ADMIN: SEND PROMOTIONAL NOTIFICATION TO CUSTOMERS.
router.post('/broadcast', adminMiddleware, async (req, res) => {
  try {
    const { title, body, data } = req.body;

    if (
      typeof title !== 'string' ||
      !title.trim() ||
      typeof body !== 'string' ||
      !body.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'A notification title and message are required.',
      });
    }

    if (title.length > 100 || body.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Title or message exceeds the allowed length.',
      });
    }

    // Include customers with either mobile or browser subscriptions.
    const [mobileUserIds, browserUserIds] = await Promise.all([
      DeviceToken.distinct('user', { isActive: true }),
      WebPushSubscription.distinct('user', { isActive: true }),
    ]);

    const userIds = [
      ...new Set([
        ...mobileUserIds.map((id) => id.toString()),
        ...browserUserIds.map((id) => id.toString()),
      ]),
    ];

    let attempted = 0;

    for (const userId of userIds) {
      try {
        await sendPushNotification({
          userId,
          title: title.trim(),
          body: body.trim(),
          category: 'promotion',
          data: {
            ...(data && typeof data === 'object' && !Array.isArray(data)
              ? data
              : {}),
            screen: 'home',
          },
        });

        attempted += 1;
      } catch (notificationError) {
        console.error(
          `Promotion notification failed for user ${userId}:`,
          notificationError
        );
      }
    }

    return res.json({
      success: true,
      message: 'Promotional notification broadcast completed.',
      customersAttempted: attempted,
    });
  } catch (error) {
    console.error('Promotional broadcast error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to send promotional notifications.',
    });
  }
});

// Get notification history.
router.get('/history', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 20)
    );

    const notifications = await Notification.find({
      user: req.user.id,
    })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const total = await Notification.countDocuments({
      user: req.user.id,
    });

    return res.json({
      success: true,
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Notification history error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch notification history.',
    });
  }
});

// Mark one notification as read.
router.put('/:id/read', async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      {
        _id: req.params.id,
        user: req.user.id,
      },
      {
        isRead: true,
      },
      {
        returnDocument: 'after',
      }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
    }

    return res.json({
      success: true,
      message: 'Notification marked as read.',
      notification,
    });
  } catch (error) {
    console.error('Mark notification read error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update notification.',
    });
  }
});

// Mark all notifications as read.
router.put('/read-all', async (req, res) => {
  try {
    await Notification.updateMany(
      {
        user: req.user.id,
        isRead: false,
      },
      {
        isRead: true,
      }
    );

    return res.json({
      success: true,
      message: 'All notifications marked as read.',
    });
  } catch (error) {
    console.error('Mark all notifications read error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update notifications.',
    });
  }
});

export default router;