import Cart from '../models/Cart.js';
import Notification from '../models/Notification.js';

import { sendPushNotification } from './pushNotificationService.js';

const REMINDER_INTERVAL = 30 * 60 * 1000; // 30 minutes
const ABANDONED_AFTER = 2 * 60 * 60 * 1000; // 2 hours
const REMINDER_COOLDOWN = 24 * 60 * 60 * 1000; // 24 hours

let reminderTimer = null;

export const sendAbandonedCartReminders = async () => {
  try {
    const now = new Date();

    const abandonedBefore = new Date(
      now.getTime() - ABANDONED_AFTER
    );

    const reminderAfter = new Date(
      now.getTime() - REMINDER_COOLDOWN
    );

    // Find carts containing products that have been inactive for 2 hours.
    const abandonedCarts = await Cart.find({
      items: { $exists: true, $ne: [] },
      updatedAt: { $lte: abandonedBefore },
    }).select('user items updatedAt');

    for (const cart of abandonedCarts) {
      try {
        // Avoid sending another reminder within 24 hours.
        const previousReminder = await Notification.findOne({
          user: cart.user,
          category: 'abandoned_cart',
          createdAt: { $gte: reminderAfter },
        }).select('_id');

        if (previousReminder) {
          continue;
        }

        await sendPushNotification({
          userId: cart.user.toString(),
          title: 'Your Shopping Cart Is Waiting! 🛍️',
          body: `You have ${cart.items.length} item(s) waiting in your FashionKart cart. Complete your shopping today!`,
          category: 'abandoned_cart',
          data: {
            screen: 'cart',
          },
        });
      } catch (customerError) {
        console.error(
          `Abandoned cart reminder failed for user ${cart.user}:`,
          customerError
        );
      }
    }

    console.log(
      `Abandoned cart reminder check completed. Found ${abandonedCarts.length} eligible carts.`
    );
  } catch (error) {
    console.error('Abandoned cart reminder service error:', error);
  }
};

// Start the recurring reminder scheduler.
export const startAbandonedCartReminderScheduler = () => {
  if (reminderTimer) {
    console.log('Abandoned cart reminder scheduler is already running.');
    return;
  }

  console.log('Abandoned cart reminder scheduler started.');

  // Check every 30 minutes.
  reminderTimer = setInterval(
    sendAbandonedCartReminders,
    REMINDER_INTERVAL
  );
};

// Stop the scheduler if needed.
export const stopAbandonedCartReminderScheduler = () => {
  if (reminderTimer) {
    clearInterval(reminderTimer);
    reminderTimer = null;
    console.log('Abandoned cart reminder scheduler stopped.');
  }
};