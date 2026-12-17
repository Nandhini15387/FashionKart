import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';

import Address from '../models/Address.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import PaymentEvent from '../models/PaymentEvent.js';
import Product from '../models/Product.js';

import { getRazorpayInstance } from '../config/razorpay.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

router.use(authMiddleware);

// Payment reservation duration: 15 minutes.
const PAYMENT_EXPIRY_MINUTES = 15;

// Record a captured payment that cannot safely complete its order.
async function recordManualReviewEvent({
  session,
  order,
  userId,
  orderId,
  paymentId,
  paymentStatus,
  reason,
}) {
  const eventId = `razorpay-payment-${paymentId}`;

  const existingEvent = await PaymentEvent.findOne({
    eventId,
  }).session(session);

  if (existingEvent) {
    return;
  }

  await PaymentEvent.create(
    [
      {
        provider: 'Razorpay',
        eventId,
        eventType: 'payment.captured',
        order: order._id,
        user: userId,
        paymentId,
        amount: order.totalAmount,
        currency: 'INR',
        status: 'Success',
        signatureVerified: true,
        processedAt: new Date(),
        details: {
          razorpayOrderId: orderId,
          paymentStatus,
          verificationSource: 'API',
          requiresManualReview: true,
          reason,
        },
      },
    ],
    { session }
  );
}

// CREATE RAZORPAY ORDER AND RESERVE PRODUCT STOCK
router.post('/create-order', async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { addressId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(addressId)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid delivery address.',
      });
    }

    const razorpay = getRazorpayInstance();

    const address = await Address.findOne({
      _id: addressId,
      user: req.user.id,
    });

    if (!address) {
      return res.status(404).json({
        success: false,
        message: 'Delivery address not found.',
      });
    }

    const cart = await Cart.findOne({
      user: req.user.id,
    });

    if (!cart || cart.items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty.',
      });
    }

    const cartSnapshot = cart.items.map((item) => ({
      product: item.product.toString(),
      size: item.size,
      color: item.color || '',
      quantity: item.quantity,
      priceAtAdd: item.priceAtAdd,
    }));

    const productIds = [
      ...new Set(cartSnapshot.map((item) => item.product)),
    ];

    const products = await Product.find({
      _id: { $in: productIds },
    });

    const productMap = new Map(
      products.map((product) => [
        product._id.toString(),
        product,
      ])
    );

    const requiredStock = new Map();
    const priceChanges = [];
    const unavailableItems = [];

    let totalAmount = 0;

    for (const item of cartSnapshot) {
      const product = productMap.get(item.product);

      requiredStock.set(
        item.product,
        (requiredStock.get(item.product) || 0) + item.quantity
      );

      if (!product || !product.isActive) {
        unavailableItems.push({
          productId: item.product,
          reason: 'Product is no longer available.',
        });

        continue;
      }

      if (Number(item.priceAtAdd) !== Number(product.price)) {
        priceChanges.push({
          productId: item.product,
          name: product.name,
          oldPrice: Number(item.priceAtAdd),
          newPrice: Number(product.price),
        });
      }

      totalAmount += Number(product.price) * item.quantity;
    }

    for (const [productId, quantity] of requiredStock.entries()) {
      const product = productMap.get(productId);

      if (!product || product.stock < quantity) {
        unavailableItems.push({
          productId,
          reason: 'Insufficient stock available.',
        });
      }
    }

    if (unavailableItems.length || priceChanges.length) {
      return res.status(409).json({
        success: false,
        requiresReview: true,
        message: 'Please review your cart before payment.',
        unavailableItems,
        priceChanges,
        updatedTotalAmount: totalAmount,
      });
    }

    const amountInPaise = Math.round(totalAmount * 100);

    if (
      !Number.isSafeInteger(amountInPaise) ||
      amountInPaise <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment amount.',
      });
    }

    // Create Razorpay order.
    const razorpayOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `FK_${Date.now()}`,
      notes: {
        userId: req.user.id.toString(),
        addressId: addressId.toString(),
      },
    });

    let createdOrder = null;

    const paymentExpiresAt = new Date(
      Date.now() + PAYMENT_EXPIRY_MINUTES * 60 * 1000
    );

    await session.withTransaction(async () => {
      const currentCart = await Cart.findOne({
        user: req.user.id,
      }).session(session);

      if (!currentCart || currentCart.items.length === 0) {
        const error = new Error(
          'Your cart changed. Please try again.'
        );
        error.statusCode = 409;
        throw error;
      }

      const currentSnapshot = currentCart.items.map((item) => ({
        product: item.product.toString(),
        size: item.size,
        color: item.color || '',
        quantity: item.quantity,
        priceAtAdd: item.priceAtAdd,
      }));

      if (
        JSON.stringify(currentSnapshot) !==
        JSON.stringify(cartSnapshot)
      ) {
        const error = new Error(
          'Your cart changed during checkout. Please try again.'
        );
        error.statusCode = 409;
        throw error;
      }

      const currentProducts = await Product.find({
        _id: { $in: productIds },
      }).session(session);

      const currentProductMap = new Map(
        currentProducts.map((product) => [
          product._id.toString(),
          product,
        ])
      );

      for (const item of cartSnapshot) {
        const product = currentProductMap.get(item.product);

        if (
          !product ||
          !product.isActive ||
          Number(product.price) !== Number(item.priceAtAdd)
        ) {
          const error = new Error(
            'Product availability or price changed. Please review your cart.'
          );
          error.statusCode = 409;
          throw error;
        }
      }

      // Reserve stock atomically.
      for (const [productId, quantity] of requiredStock.entries()) {
        const updatedProduct = await Product.findOneAndUpdate(
          {
            _id: productId,
            isActive: true,
            stock: { $gte: quantity },
          },
          {
            $inc: { stock: -quantity },
          },
          {
            new: true,
            session,
          }
        );

        if (!updatedProduct) {
          const error = new Error(
            'Stock changed during checkout. Please try again.'
          );
          error.statusCode = 409;
          throw error;
        }
      }

      const orderItems = cartSnapshot.map((item) => {
        const product = currentProductMap.get(item.product);

        return {
          product: product._id,
          name: product.name,
          image: product.image,
          price: product.price,
          size: item.size,
          color: item.color,
          quantity: item.quantity,
        };
      });

      const shippingAddress = [
        address.fullName,
        address.mobile,
        address.houseNo,
        address.street,
        address.locality,
        address.city,
        address.state,
        address.pincode,
      ]
        .filter(Boolean)
        .join(', ');

      const [order] = await Order.create(
        [
          {
            user: req.user.id,
            items: orderItems,
            totalAmount,
            shippingAddress,
            paymentMethod: 'Razorpay',
            paymentStatus: 'Pending',
            paymentExpiresAt,
            stockReservationStatus: 'Reserved',
            orderStatus: 'Placed',
            paymentReference: razorpayOrder.id,
            deliveryTimeline: [
              {
                status: 'Placed',
                description:
                  'Order created. Payment is pending.',
                timestamp: new Date(),
              },
            ],
          },
        ],
        { session }
      );

      createdOrder = order;

      await PaymentEvent.create(
        [
          {
            provider: 'Razorpay',
            eventId: `razorpay-order-${razorpayOrder.id}`,
            eventType: 'order.created',
            order: order._id,
            user: req.user.id,
            paymentId: razorpayOrder.id,
            amount: totalAmount,
            currency: 'INR',
            status: 'Pending',
            signatureVerified: false,
            details: {
              razorpayOrderId: razorpayOrder.id,
              paymentExpiresAt,
            },
          },
        ],
        { session }
      );

      currentCart.items = [];

      await currentCart.save({ session });
    });

    return res.status(201).json({
      success: true,
      message: 'Payment order created successfully.',
      order: createdOrder,
      razorpay: {
        keyId: process.env.RAZORPAY_KEY_ID,
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        expiresAt: paymentExpiresAt,
      },
    });
  } catch (error) {
    console.error('Create Razorpay order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.message || 'Unable to create payment order.',
    });
  } finally {
    await session.endSession();
  }
});

// VERIFY RAZORPAY PAYMENT SIGNATURE
router.post('/verify', async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature ||
      typeof razorpay_signature !== 'string' ||
      !/^[a-fA-F0-9]{64}$/.test(razorpay_signature)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification details are incomplete or invalid.',
      });
    }

    const order = await Order.findOne({
      paymentReference: razorpay_order_id,
      user: req.user.id,
      paymentMethod: 'Razorpay',
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Payment order not found.',
      });
    }

    const razorpay = getRazorpayInstance();

    const expectedSignature = crypto
      .createHmac(
        'sha256',
        process.env.RAZORPAY_KEY_SECRET
      )
      .update(
        `${razorpay_order_id}|${razorpay_payment_id}`
      )
      .digest('hex');

    const expectedBuffer = Buffer.from(
      expectedSignature,
      'hex'
    );

    const receivedBuffer = Buffer.from(
      razorpay_signature,
      'hex'
    );

    if (
      expectedBuffer.length !== receivedBuffer.length ||
      expectedBuffer.length === 0 ||
      !crypto.timingSafeEqual(
        expectedBuffer,
        receivedBuffer
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature.',
      });
    }

    // Confirm payment directly with Razorpay.
    const payment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    if (
      payment.order_id !== razorpay_order_id ||
      Number(payment.amount) !==
        Math.round(order.totalAmount * 100) ||
      payment.currency !== 'INR' ||
      payment.status !== 'captured'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Payment details could not be verified.',
      });
    }

    let verifiedOrder = null;
    let newlyPaid = false;
    let verificationConflict = null;

    await session.withTransaction(async () => {
      const currentOrder = await Order.findOne({
        _id: order._id,
        user: req.user.id,
      }).session(session);

      if (!currentOrder) {
        const error = new Error('Order not found.');
        error.statusCode = 404;
        throw error;
      }

      // A payment can be captured after cancellation or expiry.
      // Never restore stock or mark such an order as paid here.
      if (
        currentOrder.orderStatus === 'Cancelled' ||
        currentOrder.paymentStatus === 'Failed'
      ) {
        await recordManualReviewEvent({
          session,
          order: currentOrder,
          userId: req.user.id,
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          paymentStatus: payment.status,
          reason:
            'Payment captured after order cancellation or failure.',
        });

        verificationConflict =
          'Payment was captured after this order was cancelled or failed. Please contact support for assistance.';

        return;
      }

      // Handle an order that has already been paid.
      if (currentOrder.paymentStatus === 'Paid') {
        if (
          currentOrder.transactionId !== razorpay_payment_id
        ) {
          await recordManualReviewEvent({
            session,
            order: currentOrder,
            userId: req.user.id,
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            paymentStatus: payment.status,
            reason:
              'A different payment was captured for an order that was already paid.',
          });

          verificationConflict =
            'This order has already been paid with another transaction. The additional payment requires manual review. Please contact support.';

          return;
        }

        if (
          currentOrder.stockReservationStatus === 'Released'
        ) {
          await recordManualReviewEvent({
            session,
            order: currentOrder,
            userId: req.user.id,
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            paymentStatus: payment.status,
            reason:
              'Payment was previously recorded, but the stock reservation has been released.',
          });

          verificationConflict =
            'The payment is recorded, but the stock reservation has been released. Please contact support.';

          return;
        }

        if (
          currentOrder.stockReservationStatus === 'Reserved'
        ) {
          currentOrder.stockReservationStatus = 'Consumed';

          await currentOrder.save({ session });
        }

        verifiedOrder = currentOrder;

        const paymentEventId =
          `razorpay-payment-${razorpay_payment_id}`;

        const existingEvent = await PaymentEvent.findOne({
          eventId: paymentEventId,
        }).session(session);

        if (!existingEvent) {
          await PaymentEvent.create(
            [
              {
                provider: 'Razorpay',
                eventId: paymentEventId,
                eventType: 'payment.captured',
                order: currentOrder._id,
                user: req.user.id,
                paymentId: razorpay_payment_id,
                amount: currentOrder.totalAmount,
                currency: 'INR',
                status: 'Success',
                signatureVerified: true,
                processedAt: new Date(),
                details: {
                  razorpayOrderId: razorpay_order_id,
                  paymentStatus: payment.status,
                  verificationSource: 'API',
                },
              },
            ],
            { session }
          );
        }

        return;
      }

      // Any state other than Pending needs manual review.
      if (currentOrder.paymentStatus !== 'Pending') {
        await recordManualReviewEvent({
          session,
          order: currentOrder,
          userId: req.user.id,
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          paymentStatus: payment.status,
          reason:
            `Payment captured while order payment status was ${currentOrder.paymentStatus}.`,
        });

        verificationConflict =
          'This order is no longer awaiting payment. If money was deducted, please contact support for manual review.';

        return;
      }

      // A pending Razorpay order must still own its reservation.
      if (
        currentOrder.stockReservationStatus !== 'Reserved'
      ) {
        await recordManualReviewEvent({
          session,
          order: currentOrder,
          userId: req.user.id,
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          paymentStatus: payment.status,
          reason:
            'Payment captured without an active stock reservation.',
        });

        verificationConflict =
          'The stock reservation is no longer active. Please contact support regarding your payment.';

        return;
      }

      // Mark payment successful and consume reserved stock.
      currentOrder.paymentStatus = 'Paid';
      currentOrder.transactionId = razorpay_payment_id;
      currentOrder.stockReservationStatus = 'Consumed';

      currentOrder.deliveryTimeline.push({
        status: currentOrder.orderStatus,
        description: 'Payment received successfully.',
        timestamp: new Date(),
      });

      await currentOrder.save({ session });

      verifiedOrder = currentOrder;
      newlyPaid = true;

      const paymentEventId =
        `razorpay-payment-${razorpay_payment_id}`;

      const existingEvent = await PaymentEvent.findOne({
        eventId: paymentEventId,
      }).session(session);

      if (!existingEvent) {
        await PaymentEvent.create(
          [
            {
              provider: 'Razorpay',
              eventId: paymentEventId,
              eventType: 'payment.captured',
              order: currentOrder._id,
              user: req.user.id,
              paymentId: razorpay_payment_id,
              amount: currentOrder.totalAmount,
              currency: 'INR',
              status: 'Success',
              signatureVerified: true,
              processedAt: new Date(),
              details: {
                razorpayOrderId: razorpay_order_id,
                paymentStatus: payment.status,
                verificationSource: 'API',
              },
            },
          ],
          { session }
        );
      }
    });

    if (verificationConflict) {
      return res.status(409).json({
        success: false,
        requiresManualReview: true,
        message: verificationConflict,
      });
    }

    if (newlyPaid) {
      try {
        await sendPushNotification({
          userId: req.user.id,
          title: 'Payment Successful! 🎉',
          body: `Your FashionKart payment of ₹${verifiedOrder.totalAmount} was successful.`,
          category: 'order',
          data: {
            orderId: verifiedOrder._id.toString(),
            screen: 'orders',
          },
        });
      } catch (notificationError) {
        console.error(
          'Payment notification error:',
          notificationError
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified successfully.',
      order: verifiedOrder,
    });
  } catch (error) {
    console.error('Payment verification error:', error);

    if (error.code === 11000) {
      try {
        const existingOrder = await Order.findOne({
          paymentReference: req.body.razorpay_order_id,
          user: req.user.id,
          paymentMethod: 'Razorpay',
        });

        // Same payment already processed successfully.
        if (
          existingOrder &&
          existingOrder.paymentStatus === 'Paid' &&
          existingOrder.transactionId ===
            req.body.razorpay_payment_id &&
          existingOrder.stockReservationStatus === 'Consumed'
        ) {
          return res.status(200).json({
            success: true,
            message: 'Payment verified successfully.',
            order: existingOrder,
          });
        }

        // A concurrent request may already have recorded
        // the captured payment for manual review.
        const existingEvent = await PaymentEvent.findOne({
          eventId:
            `razorpay-payment-${req.body.razorpay_payment_id}`,
        });

        if (
          existingEvent &&
          existingEvent.details?.requiresManualReview
        ) {
          return res.status(409).json({
            success: false,
            requiresManualReview: true,
            message:
              'Your payment requires manual review. Please contact support.',
          });
        }

        if (
          existingOrder &&
          (
            existingOrder.orderStatus === 'Cancelled' ||
            existingOrder.paymentStatus === 'Failed' ||
            existingOrder.stockReservationStatus === 'Released'
          )
        ) {
          return res.status(409).json({
            success: false,
            requiresManualReview: true,
            message:
              'Your payment could not be matched to an active order. Please contact support.',
          });
        }
      } catch (lookupError) {
        console.error(
          'Duplicate payment lookup error:',
          lookupError
        );
      }
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.message || 'Payment verification failed.',
    });
  } finally {
    await session.endSession();
  }
});

export default router;