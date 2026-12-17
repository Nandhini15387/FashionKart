import express from 'express';
import mongoose from 'mongoose';

import Order from '../models/Order.js';

import adminMiddleware from '../middleware/adminMiddleware.js';
import authMiddleware from '../middleware/authMiddleware.js';

import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

// Protect all admin routes
router.use(authMiddleware);
router.use(adminMiddleware);

// GET ALL CUSTOMER ORDERS
router.get('/', async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('user', 'name email mobile')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      totalOrders: orders.length,
      orders,
    });
  } catch (error) {
    console.error('Admin Fetch Orders Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch customer orders.',
    });
  }
});

// UPDATE ORDER STATUS AND NOTIFY CUSTOMER
router.put('/status/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { orderStatus } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const allowedStatuses = [
      'Placed',
      'Confirmed',
      'Shipped',
      'Delivered',
      'Cancelled',
    ];

    if (!allowedStatuses.includes(orderStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order status.',
      });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (order.orderStatus === 'Cancelled') {
      return res.status(400).json({
        success: false,
        message: 'Cancelled orders cannot be updated.',
      });
    }

    const previousStatus = order.orderStatus;

    if (previousStatus === orderStatus) {
      return res.status(200).json({
        success: true,
        message: 'Order already has this status.',
        order,
      });
    }

    order.orderStatus = orderStatus;

    await order.save();

    const notificationDetails = {
      Confirmed: {
        title: 'Order Confirmed! 🎉',
        body: 'Your FashionKart order has been confirmed.',
        category: 'order',
      },
      Shipped: {
        title: 'Your Order Has Shipped! 🚚',
        body: 'Great news! Your FashionKart order is on its way.',
        category: 'shipping',
      },
      Delivered: {
        title: 'Order Delivered! 🎁',
        body: 'Your FashionKart order has been delivered. Enjoy your purchase!',
        category: 'delivery',
      },
      Cancelled: {
        title: 'Order Cancelled',
        body: 'Your FashionKart order has been cancelled.',
        category: 'order',
      },
    };

    const notification = notificationDetails[orderStatus];

    if (notification) {
      await sendPushNotification({
        userId: order.user.toString(),
        title: notification.title,
        body: notification.body,
        category: notification.category,
        data: {
          orderId: order._id.toString(),
          orderStatus,
          screen: 'orders',
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Order status updated successfully.',
      order,
    });
  } catch (error) {
    console.error('Admin Update Order Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update order status.',
    });
  }
});

// UPDATE PAYMENT STATUS AND NOTIFY CUSTOMER
router.put('/payment/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentStatus } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const allowedPaymentStatuses = [
      'Pending',
      'Paid',
      'Failed',
    ];

    if (!allowedPaymentStatuses.includes(paymentStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment status.',
      });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const previousPaymentStatus = order.paymentStatus;

    if (previousPaymentStatus === paymentStatus) {
      return res.status(200).json({
        success: true,
        message: 'Payment already has this status.',
        order,
      });
    }

    order.paymentStatus = paymentStatus;

    await order.save();

    const paymentNotifications = {
      Paid: {
        title: 'Payment Successful! 💳',
        body: `Payment of ₹${order.totalAmount} for your FashionKart order was successful.`,
      },
      Failed: {
        title: 'Payment Failed',
        body: 'Your FashionKart payment could not be completed. Please contact support.',
      },
      Pending: {
        title: 'Payment Pending',
        body: 'Your FashionKart payment is currently pending.',
      },
    };

    const notification = paymentNotifications[paymentStatus];

    try {
      await sendPushNotification({
        userId: order.user.toString(),
        title: notification.title,
        body: notification.body,
        category: 'payment',
        data: {
          orderId: order._id.toString(),
          paymentStatus,
          screen: 'orders',
        },
      });
    } catch (notificationError) {
      console.error(
        'Payment notification error:',
        notificationError
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Payment status updated successfully.',
      order,
    });
  } catch (error) {
    console.error('Admin Update Payment Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update payment status.',
    });
  }
});

export default router;