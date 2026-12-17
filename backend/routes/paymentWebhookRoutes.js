import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';

import Order from '../models/Order.js';
import PaymentEvent from '../models/PaymentEvent.js';
import Product from '../models/Product.js';

const router = express.Router();

// VERIFY RAZORPAY WEBHOOK SIGNATURE
const verifyWebhookSignature = (rawBody, signature) => {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (
    !webhookSecret ||
    !signature ||
    !Buffer.isBuffer(rawBody) ||
    !/^[a-fA-F0-9]{64}$/.test(signature)
  ) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuffer = Buffer.from(
    expectedSignature,
    'hex'
  );

  const receivedBuffer = Buffer.from(
    signature,
    'hex'
  );

  return (
    expectedBuffer.length === receivedBuffer.length &&
    crypto.timingSafeEqual(
      expectedBuffer,
      receivedBuffer
    )
  );
};

// RAZORPAY WEBHOOK
// This route must receive the original raw request body.
router.post('/', async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const signature =
      req.headers['x-razorpay-signature'];

    const eventId =
      req.headers['x-razorpay-event-id'];

    // STEP 1: Verify webhook signature.
    if (!verifyWebhookSignature(req.body, signature)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook signature.',
      });
    }

    // STEP 2: Validate event ID.
    if (
      !eventId ||
      typeof eventId !== 'string' ||
      eventId.trim().length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Missing Razorpay event ID.',
      });
    }

    // STEP 3: Parse webhook JSON.
    let webhookData;

    try {
      webhookData = JSON.parse(
        req.body.toString('utf8')
      );
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook JSON.',
      });
    }

    const eventType = webhookData.event;

    const payment =
      webhookData.payload?.payment?.entity;

    // STEP 4: Check supported events.
    const isCaptured =
      eventType === 'payment.captured';

    const isFailed =
      eventType === 'payment.failed';

    if (!isCaptured && !isFailed) {
      return res.status(200).json({
        success: true,
        message: 'Webhook event acknowledged.',
      });
    }

    if (
      !payment?.id ||
      !payment?.order_id ||
      !Number.isFinite(Number(payment.amount))
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment information.',
      });
    }

    // STEP 5: Find matching FashionKart order.
    const order = await Order.findOne({
      paymentReference: payment.order_id,
      paymentMethod: 'Razorpay',
    });

    if (!order) {
      console.error(
        'Razorpay webhook: FashionKart order not found.',
        payment.order_id
      );

      return res.status(200).json({
        success: true,
        message: 'Webhook acknowledged. Order not found.',
      });
    }

    // STEP 6: Verify amount and currency.
    const expectedAmount = Math.round(
      Number(order.totalAmount) * 100
    );

    const receivedAmount = Number(payment.amount);

    if (
      !Number.isSafeInteger(receivedAmount) ||
      receivedAmount !== expectedAmount ||
      payment.currency !== 'INR'
    ) {
      console.error(
        'Razorpay webhook amount or currency mismatch.',
        {
          orderId: order._id,
          expectedAmount,
          receivedAmount,
          currency: payment.currency,
        }
      );

      return res.status(400).json({
        success: false,
        message: 'Payment amount or currency mismatch.',
      });
    }

    // STEP 7: Process event transactionally.
    await session.withTransaction(async () => {
      // Prevent duplicate webhook processing.
      const existingEvent = await PaymentEvent.findOne({
        eventId,
      }).session(session);

      if (existingEvent) {
        return;
      }

      const currentOrder = await Order.findById(
        order._id
      ).session(session);

      if (!currentOrder) {
        throw new Error('Order not found.');
      }

      // Prepare audit event.
      const paymentEvent = {
        provider: 'Razorpay',
        eventId,
        eventType,
        order: currentOrder._id,
        user: currentOrder.user,
        paymentId: payment.id,
        amount: receivedAmount / 100,
        currency: payment.currency,
        status: isCaptured ? 'Success' : 'Failed',
        signatureVerified: true,
        processedAt: new Date(),
        details: {
          razorpayOrderId: payment.order_id,
          paymentStatus: payment.status,
        },
      };

      // ==========================================
      // HANDLE SUCCESSFUL PAYMENT
      // ==========================================
      if (isCaptured) {
        // Never mark a cancelled or failed order as paid.
        if (
          currentOrder.orderStatus === 'Cancelled' ||
          currentOrder.paymentStatus === 'Failed'
        ) {
          paymentEvent.details.requiresManualReview = true;
          paymentEvent.details.reason =
            'Payment captured after order cancellation or failure.';

          await PaymentEvent.create(
            [paymentEvent],
            { session }
          );

          return;
        }

        // Already paid: do not process the payment twice.
        if (currentOrder.paymentStatus === 'Paid') {
          if (
            currentOrder.transactionId !== payment.id
          ) {
            paymentEvent.details.requiresManualReview = true;
            paymentEvent.details.reason =
              'Another payment transaction exists for this order.';
          } else if (
            currentOrder.stockReservationStatus === 'Reserved'
          ) {
            // Payment was already successful, so consume
            // the reservation without restoring stock.
            currentOrder.stockReservationStatus = 'Consumed';

            await currentOrder.save({ session });
          }

          await PaymentEvent.create(
            [paymentEvent],
            { session }
          );

          return;
        }

        // Only pending orders can become paid.
        if (currentOrder.paymentStatus !== 'Pending') {
          paymentEvent.details.requiresManualReview = true;
          paymentEvent.details.reason =
            'Order is not in a pending payment state.';

          await PaymentEvent.create(
            [paymentEvent],
            { session }
          );

          return;
        }

        // Mark payment successful.
        currentOrder.paymentStatus = 'Paid';
        currentOrder.transactionId = payment.id;

        // Reserved stock is now consumed.
        currentOrder.stockReservationStatus = 'Consumed';

        currentOrder.deliveryTimeline.push({
          status: currentOrder.orderStatus,
          description:
            'Razorpay payment received successfully.',
          timestamp: new Date(),
        });

        await currentOrder.save({ session });

        await PaymentEvent.create(
          [paymentEvent],
          { session }
        );

        return;
      }

      // ==========================================
      // HANDLE FAILED PAYMENT
      // ==========================================
      if (isFailed) {
        // Never cancel or restore stock for an already-paid order.
        if (
          currentOrder.paymentStatus === 'Paid' ||
          currentOrder.orderStatus === 'Cancelled'
        ) {
          paymentEvent.details.reason =
            'Failure event received after order was already paid or cancelled.';

          await PaymentEvent.create(
            [paymentEvent],
            { session }
          );

          return;
        }

        // Only pending orders can transition to Failed.
        if (currentOrder.paymentStatus !== 'Pending') {
          await PaymentEvent.create(
            [paymentEvent],
            { session }
          );

          return;
        }

        currentOrder.paymentStatus = 'Failed';

        currentOrder.deliveryTimeline.push({
          status: currentOrder.orderStatus,
          description: 'Razorpay payment failed.',
          timestamp: new Date(),
        });

        // Restore stock ONLY if it is still reserved.
        if (
          currentOrder.stockReservationStatus === 'Reserved'
        ) {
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

          // Mark reservation released so it cannot
          // be restored a second time.
          currentOrder.stockReservationStatus = 'Released';
        }

        currentOrder.orderStatus = 'Cancelled';

        currentOrder.deliveryTimeline.push({
          status: 'Cancelled',
          description:
            'Order cancelled because payment failed. Reserved stock restored if applicable.',
          timestamp: new Date(),
        });

        await currentOrder.save({ session });

        await PaymentEvent.create(
          [paymentEvent],
          { session }
        );
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Razorpay webhook processed successfully.',
    });
  } catch (error) {
    // Concurrent duplicate webhook.
    if (error.code === 11000) {
      return res.status(200).json({
        success: true,
        message: 'Duplicate webhook event acknowledged.',
      });
    }

    console.error('Razorpay webhook error:', error);

    return res.status(500).json({
      success: false,
      message: 'Webhook processing failed.',
    });
  } finally {
    await session.endSession();
  }
});

export default router;