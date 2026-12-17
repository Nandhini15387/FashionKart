import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { createServer } from 'http';

import connectDB from './config/db.js';
import { initializeSocket } from './config/socket.js';

import { startAbandonedCartReminderScheduler } from './services/abandonedCartReminderService.js';
import { startPendingPaymentExpiryScheduler } from './services/pendingPaymentExpiryService.js';
import { startExpoReceiptScheduler } from './services/pushNotificationService.js';

// Models
import User from './models/User.js';

// Middleware
import authMiddleware from './middleware/authMiddleware.js';

// Routes
import addressRoutes from './routes/addressRoutes.js';
import adminOrderRoutes from './routes/adminOrderRoutes.js';
import adminProductRoutes from './routes/adminProductRoutes.js';
import authRoutes from './routes/authRoutes.js';
import browsingHistoryRoutes from './routes/browsingHistoryRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import mockPaymentRoutes from './routes/mockPaymentRoutes.js';
import paymentWebhookRoutes from './routes/paymentWebhookRoutes.js';
import productRoutes from './routes/productRoutes.js';
import recentlyViewedRoutes from './routes/recentlyViewedRoutes.js';
import recommendationRoutes from './routes/recommendationRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import wishlistRoutes from './routes/wishlistRoutes.js';

dotenv.config();

const app = express();

// Create HTTP server.
const httpServer = createServer(app);

// Initialize Socket.IO.
initializeSocket(httpServer);

// GENERAL MIDDLEWARE
app.use(cors());

// IMPORTANT: Razorpay webhook must receive the raw request body.
// Keep this BEFORE express.json().
app.use(
  '/api/payment-webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  paymentWebhookRoutes
);

// Parse JSON for other API routes.
app.use(express.json());

// HEALTH CHECK
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'FashionKart API is running!',
  });
});

// API ROUTES
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/orders', orderRoutes);

// Payment APIs
app.use('/api/payments/mock', mockPaymentRoutes);
app.use('/api/payments', paymentRoutes);

app.use('/api/admin/orders', adminOrderRoutes);
app.use('/api/admin/products', adminProductRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/recently-viewed', recentlyViewedRoutes);
app.use('/api/browsing-history', browsingHistoryRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/notifications', notificationRoutes);

// USER PROFILE API
app.get('/api/auth/profile', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    console.error('Profile Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch profile.',
    });
  }
});

// UPDATE USER THEME PREFERENCE API
app.put('/api/auth/theme', authMiddleware, async (req, res) => {
  try {
    const { themePreference } = req.body;

    const allowedThemes = ['system', 'light', 'dark'];

    if (!allowedThemes.includes(themePreference)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid theme preference.',
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { themePreference },
      {
        new: true,
        runValidators: true,
      }
    ).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Theme preference updated successfully.',
      themePreference: user.themePreference,
    });
  } catch (error) {
    console.error('Theme Update Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update theme preference.',
    });
  }
});

// START SERVER
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    startAbandonedCartReminderScheduler();
    startExpoReceiptScheduler();
    startPendingPaymentExpiryScheduler();

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
      console.log('Socket.IO is ready for connections.');
      console.log('Notification APIs are ready.');
      console.log('Admin product APIs are ready.');
      console.log('Abandoned cart reminders are scheduled.');
      console.log('Expo delivery receipt checks are scheduled.');
      console.log('Pending payment expiry scheduler initialized.');
      console.log('Theme synchronization API is ready.');
      console.log('Razorpay payment APIs are registered.');
      console.log('Razorpay webhook route is registered.');
      console.log('Mock payment APIs are registered.');
      console.log(
        `Mock payments enabled: ${process.env.MOCK_PAYMENTS_ENABLED === 'true'}`
      );
    });
  } catch (error) {
    console.error('Server startup failed:', error.message);
    process.exit(1);
  }
};

startServer();