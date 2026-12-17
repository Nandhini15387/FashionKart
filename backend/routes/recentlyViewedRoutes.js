import express from 'express';
import mongoose from 'mongoose';

import { getIO } from '../config/socket.js';
import authMiddleware from '../middleware/authMiddleware.js';

import Order from '../models/Order.js';
import Product from '../models/Product.js';
import RecentlyViewed from '../models/RecentlyViewed.js';

const router = express.Router();

router.use(authMiddleware);

const LIMIT = 20;

// Keep only the latest 20 products.
const limitRecentlyViewed = async (userId) => {
  const records = await RecentlyViewed.find({ user: userId })
    .sort({ viewedAt: -1, _id: -1 })
    .select('_id');

  if (records.length > LIMIT) {
    const oldRecords = records.slice(LIMIT).map((item) => item._id);

    await RecentlyViewed.deleteMany({
      _id: { $in: oldRecords },
    });
  }
};

// Fetch latest history and notify all connected devices of this user.
const emitRecentlyViewedUpdate = async (userId) => {
  try {
    const recentlyViewed = await RecentlyViewed.find({
      user: userId,
    })
      .sort({ viewedAt: -1, _id: -1 })
      .limit(LIMIT)
      .populate('product');

    const products = recentlyViewed
      .filter((item) => item.product)
      .map((item) => ({
        ...item.product.toObject(),
        viewedAt: item.viewedAt,
      }));

    getIO()
      .to(`user:${userId}`)
      .emit('recentlyViewedUpdated', {
        success: true,
        count: products.length,
        products,
      });

  } catch (error) {
    console.error('Socket Recently Viewed Update Error:', error.message);
  }
};

// GET RECENTLY VIEWED PRODUCTS
router.get('/', async (req, res) => {
  try {
    const userId = req.user.id;

    const recentlyViewed = await RecentlyViewed.find({
      user: userId,
    })
      .sort({ viewedAt: -1, _id: -1 })
      .limit(LIMIT)
      .populate('product');

    res.status(200).json({
      success: true,
      count: recentlyViewed.length,
      products: recentlyViewed
        .filter((item) => item.product)
        .map((item) => ({
          ...item.product.toObject(),
          viewedAt: item.viewedAt,
        })),
    });
  } catch (error) {
    console.error('Recently Viewed Error:', error.message);

    res.status(500).json({
      success: false,
      message: 'Unable to fetch recently viewed products.',
    });
  }
});

// GET CONTINUE SHOPPING PRODUCTS
router.get('/continue-shopping', async (req, res) => {
  try {
    const userId = req.user.id;

    const orders = await Order.find({
      user: userId,
      orderStatus: { $ne: 'Cancelled' },
    }).select('items.product');

    const purchasedProductIds = new Set();

    orders.forEach((order) => {
      order.items.forEach((item) => {
        if (item.product) {
          purchasedProductIds.add(item.product.toString());
        }
      });
    });

    const recentlyViewed = await RecentlyViewed.find({
      user: userId,
    })
      .sort({ viewedAt: -1, _id: -1 })
      .limit(LIMIT)
      .populate('product');

    const continueShoppingProducts = recentlyViewed
      .filter((item) => {
        if (!item.product) {
          return false;
        }

        return !purchasedProductIds.has(
          item.product._id.toString()
        );
      })
      .map((item) => ({
        ...item.product.toObject(),
        viewedAt: item.viewedAt,
      }));

    return res.status(200).json({
      success: true,
      count: continueShoppingProducts.length,
      products: continueShoppingProducts,
    });

  } catch (error) {
    console.error('Continue Shopping Error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch continue shopping products.',
    });
  }
});

// MERGE GUEST HISTORY WITH USER HISTORY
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

    if (products.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Too many products to synchronize.',
      });
    }

    const uniqueProducts = new Map();

    products.forEach((item) => {
      if (
        item &&
        mongoose.isValidObjectId(item.productId)
      ) {
        const viewedAt = item.viewedAt
          ? new Date(item.viewedAt)
          : new Date();

        if (!Number.isNaN(viewedAt.getTime())) {
          const id = item.productId.toString();
          const existing = uniqueProducts.get(id);

          if (!existing || viewedAt > existing.viewedAt) {
            uniqueProducts.set(id, {
              productId: id,
              viewedAt,
            });
          }
        }
      }
    });

    const guestHistory = [...uniqueProducts.values()]
      .sort((a, b) => a.viewedAt - b.viewedAt);

    for (const item of guestHistory) {
      const productExists = await Product.exists({
        _id: item.productId,
      });

      if (!productExists) {
        continue;
      }

      await RecentlyViewed.findOneAndUpdate(
        {
          user: userId,
          product: item.productId,
        },
        {
          $max: {
            viewedAt: item.viewedAt,
          },
          $setOnInsert: {
            user: userId,
            product: item.productId,
          },
        },
        {
          upsert: true,
          returnDocument: 'after',
        }
      );
    }

    await limitRecentlyViewed(userId);

    const recentlyViewed = await RecentlyViewed.find({
      user: userId,
    })
      .sort({ viewedAt: -1, _id: -1 })
      .limit(LIMIT)
      .populate('product');

    const formattedProducts = recentlyViewed
      .filter((item) => item.product)
      .map((item) => ({
        ...item.product.toObject(),
        viewedAt: item.viewedAt,
      }));

    // Notify all connected devices after synchronization.
    await emitRecentlyViewedUpdate(userId);

    res.status(200).json({
      success: true,
      message: 'Recently viewed history synchronized successfully.',
      count: formattedProducts.length,
      products: formattedProducts,
    });

  } catch (error) {
    console.error('Recently Viewed Sync Error:', error.message);

    res.status(500).json({
      success: false,
      message: 'Unable to synchronize recently viewed products.',
    });
  }
});

// RECORD A PRODUCT VIEW
router.post('/:productId', async (req, res) => {
  try {
    const userId = req.user.id;
    const { productId } = req.params;

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    const productExists = await Product.exists({
      _id: productId,
    });

    if (!productExists) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    await RecentlyViewed.findOneAndUpdate(
      {
        user: userId,
        product: productId,
      },
      {
        $set: {
          viewedAt: new Date(),
        },
        $setOnInsert: {
          user: userId,
          product: productId,
        },
      },
      {
        upsert: true,
        returnDocument: 'after',
      }
    );

    await limitRecentlyViewed(userId);

    // Notify every connected device belonging to this user.
    await emitRecentlyViewedUpdate(userId);

    res.status(200).json({
      success: true,
      message: 'Product view recorded and synchronized successfully.',
    });

  } catch (error) {
    console.error('Record Product View Error:', error.message);

    res.status(500).json({
      success: false,
      message: 'Unable to record product view.',
    });
  }
});

export default router;