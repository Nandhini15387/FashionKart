import express from 'express';

import adminMiddleware from '../middleware/adminMiddleware.js';
import authMiddleware from '../middleware/authMiddleware.js';

import DeviceToken from '../models/DeviceToken.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';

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

// Remove or deactivate a device.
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

    // Find customers with at least one active device.
    const userIds = await DeviceToken.distinct('user', {
      isActive: true,
    });

    let attempted = 0;

    // Send individually so customer preferences are respected.
    for (const userId of userIds) {
      try {
        await sendPushNotification({
          userId: userId.toString(),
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