import mongoose from 'mongoose';

import Order from '../models/Order.js';
import PaymentEvent from '../models/PaymentEvent.js';
import Product from '../models/Product.js';

import {
    getRazorpayInstance,
    isRazorpayConfigured,
} from '../config/razorpay.js';

const CHECK_INTERVAL = 60 * 1000;
const BATCH_SIZE = 50;

let expiryScheduler = null;
let isProcessing = false;

// Check and expire pending Razorpay payments.
const expirePendingPayments = async () => {
  if (!isRazorpayConfigured()) {
    return;
  }

  if (isProcessing) {
    return;
  }

  isProcessing = true;

  try {
    const razorpay = getRazorpayInstance();

    const expiredOrders = await Order.find({
      paymentMethod: 'Razorpay',
      paymentStatus: 'Pending',
      orderStatus: { $ne: 'Cancelled' },
      stockReservationStatus: 'Reserved',
      paymentExpiresAt: { $lte: new Date() },
    })
      .sort({ paymentExpiresAt: 1 })
      .limit(BATCH_SIZE);

    for (const order of expiredOrders) {
      try {
        // Confirm the actual payment order status with Razorpay.
        const razorpayOrder = await razorpay.orders.fetch(
          order.paymentReference
        );

        // Release stock only when Razorpay confirms that
        // the order is still created and no amount was paid.
        if (
          razorpayOrder.status !== 'created' ||
          Number(razorpayOrder.amount_paid || 0) !== 0
        ) {
          console.log(
            `Payment expiry skipped for order ${order._id}. Razorpay status: ${razorpayOrder.status}`
          );

          continue;
        }

        const session = await mongoose.startSession();

        try {
          await session.withTransaction(async () => {
            // Recheck the order inside the transaction.
            const currentOrder = await Order.findOne({
              _id: order._id,
              paymentMethod: 'Razorpay',
              paymentStatus: 'Pending',
              orderStatus: { $ne: 'Cancelled' },
              stockReservationStatus: 'Reserved',
              paymentExpiresAt: { $lte: new Date() },
            }).session(session);

            // Another process may already have handled it.
            if (!currentOrder) {
              return;
            }

            // Prevent duplicate expiry audit events.
            const eventId =
              `razorpay-expired-${currentOrder._id}`;

            const existingEvent = await PaymentEvent.findOne({
              eventId,
            }).session(session);

            if (existingEvent) {
              return;
            }

            // Calculate stock quantities by product.
            const stockToRestore = new Map();

            for (const item of currentOrder.items) {
              if (!item.product) {
                continue;
              }

              const productId = item.product.toString();

              stockToRestore.set(
                productId,
                (stockToRestore.get(productId) || 0) +
                  item.quantity
              );
            }

            // Restore reserved stock.
            for (const [
              productId,
              quantity,
            ] of stockToRestore.entries()) {
              const result = await Product.updateOne(
                { _id: productId },
                {
                  $inc: {
                    stock: quantity,
                  },
                },
                { session }
              );

              if (result.matchedCount !== 1) {
                throw new Error(
                  `Unable to restore stock for product ${productId}.`
                );
              }
            }

            // Update order payment and stock statuses.
            currentOrder.paymentStatus = 'Failed';
            currentOrder.orderStatus = 'Cancelled';
            currentOrder.stockReservationStatus = 'Released';

            currentOrder.deliveryTimeline.push({
              status: 'Cancelled',
              description:
                'Payment expired after 15 minutes. Reserved stock restored.',
              timestamp: new Date(),
            });

            await currentOrder.save({ session });

            // Record payment expiry for auditing.
            await PaymentEvent.create(
              [
                {
                  provider: 'Razorpay',
                  eventId,
                  eventType: 'payment.expired',
                  order: currentOrder._id,
                  user: currentOrder.user,
                  paymentId: currentOrder.paymentReference,
                  amount: currentOrder.totalAmount,
                  currency: 'INR',
                  status: 'Failed',
                  signatureVerified: false,
                  processedAt: new Date(),
                  details: {
                    razorpayOrderId:
                      currentOrder.paymentReference,
                    reason:
                      'Payment was not completed within 15 minutes.',
                    stockRestored: true,
                  },
                },
              ],
              { session }
            );

            console.log(
              `Expired payment processed. Order: ${currentOrder._id}`
            );
          });
        } finally {
          await session.endSession();
        }
      } catch (orderError) {
        console.error(
          `Payment expiry failed for order ${order._id}:`,
          orderError.message
        );
      }
    }
  } catch (error) {
    console.error(
      'Pending payment expiry scheduler error:',
      error
    );
  } finally {
    isProcessing = false;
  }
};

// Start the scheduler.
export const startPendingPaymentExpiryScheduler = () => {
  if (expiryScheduler) {
    console.log(
      'Pending payment expiry scheduler is already running.'
    );
    return;
  }

  if (!isRazorpayConfigured()) {
    console.log(
      'Pending payment expiry scheduler is waiting for Razorpay credentials.'
    );
    return;
  }

  console.log(
    'Pending payment expiry scheduler started.'
  );

  // Run once when the server starts.
  expirePendingPayments();

  // Check for expired payments every minute.
  expiryScheduler = setInterval(() => {
    expirePendingPayments();
  }, CHECK_INTERVAL);
};

// Stop the scheduler if required.
export const stopPendingPaymentExpiryScheduler = () => {
  if (expiryScheduler) {
    clearInterval(expiryScheduler);
    expiryScheduler = null;

    console.log(
      'Pending payment expiry scheduler stopped.'
    );
  }
};