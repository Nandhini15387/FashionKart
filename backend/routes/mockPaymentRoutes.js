import express from 'express';
import mongoose from 'mongoose';

import Address from '../models/Address.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import PaymentEvent from '../models/PaymentEvent.js';
import Product from '../models/Product.js';

import authMiddleware from '../middleware/authMiddleware.js';
import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

router.use(authMiddleware);

const PAYMENT_EXPIRY_MINUTES = 15;

const isMockPaymentsEnabled = () =>
  process.env.MOCK_PAYMENTS_ENABLED === 'true';

// CREATE A MOCK PAYMENT ORDER AND RESERVE STOCK
router.post('/create-order', async (req, res) => {
  if (!isMockPaymentsEnabled()) {
    return res.status(403).json({
      success: false,
      message: 'Mock payments are disabled.',
    });
  }

  const session = await mongoose.startSession();

  try {
    const { addressId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(addressId)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid delivery address.',
      });
    }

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

    const mockReference =
      `mock_${new mongoose.Types.ObjectId().toString()}`;

    const paymentExpiresAt = new Date(
      Date.now() + PAYMENT_EXPIRY_MINUTES * 60 * 1000
    );

    let createdOrder = null;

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

      // Reserve product stock atomically.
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
            paymentMethod: 'Mock',
            paymentStatus: 'Pending',
            paymentExpiresAt,
            stockReservationStatus: 'Reserved',
            orderStatus: 'Placed',
            paymentReference: mockReference,
            deliveryTimeline: [
              {
                status: 'Placed',
                description:
                  'Test order created. Simulated payment is pending.',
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
            provider: 'Mock',
            eventId: `mock-order-${mockReference}`,
            eventType: 'mock.payment.created',
            order: order._id,
            user: req.user.id,
            paymentId: mockReference,
            amount: totalAmount,
            currency: 'INR',
            status: 'Pending',
            signatureVerified: false,
            details: {
              testMode: true,
              paymentExpiresAt,
              note: 'No real money was collected.',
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
      message: 'Test payment order created successfully.',
      testMode: true,
      notice: 'This is a simulation. No real money will be collected.',
      order: createdOrder,
      mockPayment: {
        orderId: createdOrder._id,
        paymentReference: mockReference,
        amount: amountInPaise,
        currency: 'INR',
        expiresAt: paymentExpiresAt,
        availableScenarios: ['success', 'failure'],
      },
    });
  } catch (error) {
    console.error('Create mock payment order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.message || 'Unable to create test payment order.',
    });
  } finally {
    await session.endSession();
  }
});

// CREATE A DIRECT BUY-NOW MOCK PAYMENT ORDER
// This endpoint orders only the selected product.
// It does NOT read, modify, or clear the user's cart.
router.post('/create-direct-order', async (req, res) => {
  if (!isMockPaymentsEnabled()) {
    return res.status(403).json({
      success: false,
      message: 'Mock payments are disabled.',
    });
  }

  const session = await mongoose.startSession();

  try {
    const {
      addressId,
      productId,
      size,
      color,
      quantity = 1,
    } = req.body;

    if (
      !mongoose.Types.ObjectId.isValid(addressId) ||
      !mongoose.Types.ObjectId.isValid(productId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid address and product.',
      });
    }

    if (quantity !== 1) {
      return res.status(400).json({
        success: false,
        message: 'Buy Now supports one unit of the selected product.',
      });
    }

    if (!size || typeof size !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid product size.',
      });
    }

    if (color !== undefined && typeof color !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid product color.',
      });
    }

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

    const product = await Product.findOne({
      _id: productId,
      isActive: true,
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'This product is no longer available.',
      });
    }

    if (
      Array.isArray(product.sizes) &&
      !product.sizes.includes(size)
    ) {
      return res.status(400).json({
        success: false,
        message: 'The selected size is not available.',
      });
    }

    const selectedColor = color || '';

    if (
      Array.isArray(product.colors) &&
      product.colors.length > 0 &&
      !product.colors.some(
        (availableColor) =>
          availableColor.toLowerCase() ===
          selectedColor.toLowerCase()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'The selected color is not available.',
      });
    }

    if (product.stock < 1) {
      return res.status(409).json({
        success: false,
        message: 'This product is currently out of stock.',
      });
    }

    const mockReference =
      `mock_${new mongoose.Types.ObjectId().toString()}`;

    const paymentExpiresAt = new Date(
      Date.now() + PAYMENT_EXPIRY_MINUTES * 60 * 1000
    );

    let createdOrder = null;
    let totalAmount = 0;

    await session.withTransaction(async () => {
      // Recheck the product inside the transaction.
      const currentProduct = await Product.findOne({
        _id: productId,
        isActive: true,
      }).session(session);

      if (!currentProduct) {
        const error = new Error(
          'This product is no longer available.'
        );
        error.statusCode = 409;
        throw error;
      }

      if (
        !currentProduct.sizes.includes(size) ||
        (
          currentProduct.colors.length > 0 &&
          !currentProduct.colors.some(
            (availableColor) =>
              availableColor.toLowerCase() ===
              selectedColor.toLowerCase()
          )
        )
      ) {
        const error = new Error(
          'The selected product variant is no longer available.'
        );
        error.statusCode = 409;
        throw error;
      }

      totalAmount = Number(currentProduct.price);

      const amountInPaise = Math.round(totalAmount * 100);

      if (
        !Number.isSafeInteger(amountInPaise) ||
        amountInPaise <= 0
      ) {
        const error = new Error('Invalid payment amount.');
        error.statusCode = 400;
        throw error;
      }

      // Reserve exactly one unit of this product.
      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: productId,
          isActive: true,
          stock: { $gte: 1 },
        },
        {
          $inc: { stock: -1 },
        },
        {
          new: true,
          session,
        }
      );

      if (!updatedProduct) {
        const error = new Error(
          'This product is out of stock. Please try again.'
        );
        error.statusCode = 409;
        throw error;
      }

      const orderItems = [
        {
          product: currentProduct._id,
          name: currentProduct.name,
          image: currentProduct.image,
          price: currentProduct.price,
          size,
          color: selectedColor,
          quantity: 1,
        },
      ];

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
            paymentMethod: 'Mock',
            paymentStatus: 'Pending',
            paymentExpiresAt,
            stockReservationStatus: 'Reserved',
            orderStatus: 'Placed',
            paymentReference: mockReference,
            deliveryTimeline: [
              {
                status: 'Placed',
                description:
                  'Direct Buy Now test order created. Simulated payment is pending.',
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
            provider: 'Mock',
            eventId: `mock-order-${mockReference}`,
            eventType: 'mock.payment.created',
            order: order._id,
            user: req.user.id,
            paymentId: mockReference,
            amount: totalAmount,
            currency: 'INR',
            status: 'Pending',
            signatureVerified: false,
            details: {
              testMode: true,
              directPurchase: true,
              productId: productId.toString(),
              paymentExpiresAt,
              note: 'No real money was collected.',
            },
          },
        ],
        { session }
      );
    });

    return res.status(201).json({
      success: true,
      message: 'Direct test payment order created successfully.',
      testMode: true,
      notice: 'This is a simulation. No real money will be collected.',
      order: createdOrder,
      mockPayment: {
        orderId: createdOrder._id,
        paymentReference: mockReference,
        amount: Math.round(totalAmount * 100),
        currency: 'INR',
        expiresAt: paymentExpiresAt,
        availableScenarios: ['success', 'failure'],
      },
    });
  } catch (error) {
    console.error('Create direct mock payment order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.message || 'Unable to create direct test payment order.',
    });
  } finally {
    await session.endSession();
  }
});

// COMPLETE A MOCK PAYMENT
router.post('/complete', async (req, res) => {
  if (!isMockPaymentsEnabled()) {
    return res.status(403).json({
      success: false,
      message: 'Mock payments are disabled.',
    });
  }

  const session = await mongoose.startSession();

  try {
    const { orderId, scenario } = req.body;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid order ID is required.',
      });
    }

    if (!['success', 'failure'].includes(scenario)) {
      return res.status(400).json({
        success: false,
        message: 'Choose a valid test payment scenario.',
      });
    }

    let completedOrder = null;
    let newlyPaid = false;
    let paymentFailed = false;
    let alreadyProcessed = false;

    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: orderId,
        user: req.user.id,
        paymentMethod: 'Mock',
      }).session(session);

      if (!order) {
        const error = new Error('Test payment order not found.');
        error.statusCode = 404;
        throw error;
      }

      if (order.paymentStatus === 'Paid') {
        if (scenario === 'success') {
          completedOrder = order;
          alreadyProcessed = true;
          return;
        }

        const error = new Error(
          'This test payment has already succeeded.'
        );
        error.statusCode = 409;
        throw error;
      }

      if (
        order.paymentStatus === 'Failed' ||
        order.orderStatus === 'Cancelled'
      ) {
        if (scenario === 'failure') {
          completedOrder = order;
          paymentFailed = true;
          alreadyProcessed = true;
          return;
        }

        const error = new Error(
          'This test payment has already failed or been cancelled.'
        );
        error.statusCode = 409;
        throw error;
      }

      if (
        order.paymentStatus !== 'Pending' ||
        order.stockReservationStatus !== 'Reserved'
      ) {
        const error = new Error(
          'This order is no longer awaiting test payment.'
        );
        error.statusCode = 409;
        throw error;
      }

      if (
        order.paymentExpiresAt &&
        order.paymentExpiresAt <= new Date()
      ) {
        const error = new Error(
          'The test payment session has expired.'
        );
        error.statusCode = 409;
        throw error;
      }

      const eventId = `mock-payment-${order._id}`;

      const existingEvent = await PaymentEvent.findOne({
        eventId,
      }).session(session);

      if (existingEvent) {
        const error = new Error(
          'This test payment has already been processed.'
        );
        error.statusCode = 409;
        throw error;
      }

      if (scenario === 'success') {
        const mockTransactionId =
          `MOCK_TXN_${new mongoose.Types.ObjectId().toString()}`;

        order.paymentStatus = 'Paid';
        order.transactionId = mockTransactionId;
        order.stockReservationStatus = 'Consumed';

        order.deliveryTimeline.push({
          status: order.orderStatus,
          description:
            'Simulated test payment successful. No real money was collected.',
          timestamp: new Date(),
        });

        await order.save({ session });

        await PaymentEvent.create(
          [
            {
              provider: 'Mock',
              eventId,
              eventType: 'mock.payment.succeeded',
              order: order._id,
              user: req.user.id,
              paymentId: mockTransactionId,
              amount: order.totalAmount,
              currency: 'INR',
              status: 'Success',
              signatureVerified: false,
              processedAt: new Date(),
              details: {
                testMode: true,
                scenario: 'success',
                note: 'Simulated payment only. No real money was collected.',
              },
            },
          ],
          { session }
        );

        completedOrder = order;
        newlyPaid = true;
      } else {
        // Restore reserved stock when a simulated payment fails.
        const quantitiesByProduct = new Map();

        for (const item of order.items) {
          const productId = item.product.toString();

          quantitiesByProduct.set(
            productId,
            (quantitiesByProduct.get(productId) || 0) +
              item.quantity
          );
        }

        for (const [productId, quantity] of quantitiesByProduct) {
          const restoredProduct = await Product.findOneAndUpdate(
            { _id: productId },
            { $inc: { stock: quantity } },
            { new: true, session }
          );

          if (!restoredProduct) {
            const error = new Error(
              'A product could not be found while restoring stock. No changes were committed.'
            );
            error.statusCode = 409;
            throw error;
          }
        }

        order.paymentStatus = 'Failed';
        order.orderStatus = 'Cancelled';
        order.stockReservationStatus = 'Released';

        order.deliveryTimeline.push({
          status: 'Cancelled',
          description:
            'Simulated test payment failed. Reserved stock was restored. No real money was collected.',
          timestamp: new Date(),
        });

        await order.save({ session });

        await PaymentEvent.create(
          [
            {
              provider: 'Mock',
              eventId,
              eventType: 'mock.payment.failed',
              order: order._id,
              user: req.user.id,
              paymentId: order.paymentReference,
              amount: order.totalAmount,
              currency: 'INR',
              status: 'Failed',
              signatureVerified: false,
              processedAt: new Date(),
              details: {
                testMode: true,
                scenario: 'failure',
                stockRestored: true,
                note: 'Simulated payment only. No real money was collected.',
              },
            },
          ],
          { session }
        );

        completedOrder = order;
        paymentFailed = true;
      }
    });

    if (newlyPaid) {
      try {
        await sendPushNotification({
          userId: req.user.id,
          title: 'Test Payment Successful! 🎉',
          body: `Your simulated FashionKart payment of ₹${completedOrder.totalAmount} was successful. No real money was collected.`,
          category: 'order',
          data: {
            orderId: completedOrder._id.toString(),
            screen: 'orders',
          },
        });
      } catch (notificationError) {
        console.error(
          'Mock payment notification error:',
          notificationError
        );
      }
    }

    return res.status(200).json({
      success: true,
      testMode: true,
      alreadyProcessed,
      paymentStatus: paymentFailed ? 'Failed' : 'Paid',
      message: paymentFailed
        ? 'Simulated payment failure recorded. Reserved stock was restored. No real money was collected.'
        : 'Simulated payment successful. No real money was collected.',
      order: completedOrder,
    });
  } catch (error) {
    console.error('Complete mock payment error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.message || 'Unable to complete test payment.',
    });
  } finally {
    await session.endSession();
  }
});

export default router;