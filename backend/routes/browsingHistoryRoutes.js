import express from 'express';
import mongoose from 'mongoose';

import { getIO } from '../config/socket.js';
import authMiddleware from '../middleware/authMiddleware.js';
import BrowsingHistory from '../models/BrowsingHistory.js';
import Product from '../models/Product.js';

const router = express.Router();

router.use(authMiddleware);

const HISTORY_LIMIT = 50;

// Keep only the latest 50 unique products.
const limitBrowsingHistory = async (userId) => {
  const records = await BrowsingHistory.find({ user: userId })
    .sort({ viewedAt: -1 })
    .select('_id')
    .lean();

  if (records.length > HISTORY_LIMIT) {
    const oldRecordIds = records
      .slice(HISTORY_LIMIT)
      .map((record) => record._id);

    await BrowsingHistory.deleteMany({
      _id: { $in: oldRecordIds },
    });
  }
};

// GET browsing history.
router.get('/', async (req, res) => {
  try {
    const history = await BrowsingHistory.find({
      user: req.user.id,
    })
      .sort({ viewedAt: -1 })
      .limit(HISTORY_LIMIT)
      .populate('product')
      .lean();

    const validHistory = history.filter(
      (record) => record.product && record.product.isActive
    );

    return res.status(200).json({
      success: true,
      count: validHistory.length,
      history: validHistory,
    });
  } catch (error) {
    console.error('Browsing History Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch browsing history.',
    });
  }
});

// SYNC guest browsing history after login.
router.post('/sync', async (req, res) => {
  try {
    const userId = req.user.id;
    const { products } = req.body;

    if (!Array.isArray(products)) {
      return res.status(400).json({
        success: false,
        message: 'Products must be an array.',
      });
    }

    // Validate IDs and keep the latest timestamp per product.
    const uniqueProducts = new Map();

    products.forEach((item) => {
      if (
        !item ||
        !mongoose.Types.ObjectId.isValid(item.productId)
      ) {
        return;
      }

      const parsedDate = item.viewedAt
        ? new Date(item.viewedAt)
        : new Date();

      const viewedAt = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : parsedDate;

      const productId = item.productId.toString();
      const existing = uniqueProducts.get(productId);

      if (!existing || viewedAt > existing.viewedAt) {
        uniqueProducts.set(productId, {
          productId,
          viewedAt,
        });
      }
    });

    const guestProducts = Array.from(uniqueProducts.values());

    if (guestProducts.length > 0) {
      const productIds = guestProducts.map(
        (item) => item.productId
      );

      // Only synchronize active products.
      const activeProducts = await Product.find({
        _id: { $in: productIds },
        isActive: true,
      })
        .select('_id')
        .lean();

      const activeProductIds = new Set(
        activeProducts.map((product) => product._id.toString())
      );

      const operations = guestProducts
        .filter((item) => activeProductIds.has(item.productId))
        .map((item) => ({
          updateOne: {
            filter: {
              user: userId,
              product: item.productId,
            },
            update: {
              $max: {
                viewedAt: item.viewedAt,
              },
              $setOnInsert: {
                user: userId,
                product: item.productId,
              },
            },
            upsert: true,
          },
        }));

      if (operations.length > 0) {
        await BrowsingHistory.bulkWrite(operations);
      }
    }

    await limitBrowsingHistory(userId);

    const history = await BrowsingHistory.find({
      user: userId,
    })
      .sort({ viewedAt: -1 })
      .limit(HISTORY_LIMIT)
      .populate('product')
      .lean();

    const validHistory = history.filter(
      (record) => record.product && record.product.isActive
    );

    getIO().to(`user:${userId}`).emit('browsingHistoryUpdated', {
      message: 'Browsing history synchronized.',
    });

    return res.status(200).json({
      success: true,
      message: 'Browsing history synchronized successfully.',
      count: validHistory.length,
      history: validHistory,
    });
  } catch (error) {
    console.error('Browsing History Sync Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to synchronize browsing history.',
    });
  }
});

// Record product view.
router.post('/:productId', async (req, res) => {
  try {
    const { productId } = req.params;
    const userId = req.user.id;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    const product = await Product.findOne({
      _id: productId,
      isActive: true,
    }).select('_id');

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    await BrowsingHistory.findOneAndUpdate(
      {
        user: userId,
        product: productId,
      },
      {
        $set: {
          viewedAt: new Date(),
        },
      },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
      }
    );

    await limitBrowsingHistory(userId);

    getIO().to(`user:${userId}`).emit('browsingHistoryUpdated', {
      message: 'Browsing history updated.',
    });

    return res.status(200).json({
      success: true,
      message: 'Browsing history updated successfully.',
    });
  } catch (error) {
    console.error('Record Browsing History Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update browsing history.',
    });
  }
});

export default router;