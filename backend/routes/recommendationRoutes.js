import express from 'express';
import jwt from 'jsonwebtoken';

import BrowsingHistory from '../models/BrowsingHistory.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Review from '../models/Review.js';
import Wishlist from '../models/Wishlist.js';

const router = express.Router();

const RECOMMENDATION_LIMIT = 20;
const RECENT_PURCHASE_DAYS = 30;
const TRENDING_DAYS = 7;

// GET PERSONALIZED PRODUCT RECOMMENDATIONS
router.get('/', async (req, res) => {
  try {
    let userId = null;

    // Identify logged-in users without blocking guests.
    const authHeader = req.headers.authorization;

    if (authHeader?.startsWith('Bearer ')) {
      try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.id;
      } catch {
        userId = null;
      }
    }

    const now = new Date();

    const recentPurchaseDate = new Date(
      now.getTime() - RECENT_PURCHASE_DAYS * 24 * 60 * 60 * 1000
    );

    const trendingDate = new Date(
      now.getTime() - TRENDING_DAYS * 24 * 60 * 60 * 1000
    );

    // Fetch common recommendation signals in parallel.
    const [
      trendingProducts,
      bestSellingProducts,
      topRatedProducts,
    ] = await Promise.all([
      BrowsingHistory.aggregate([
        {
          $match: {
            viewedAt: { $gte: trendingDate },
          },
        },
        {
          $group: {
            _id: '$product',
            views: { $sum: 1 },
          },
        },
        { $sort: { views: -1 } },
        { $limit: 30 },
      ]),

      Order.aggregate([
        {
          $match: {
            orderStatus: { $ne: 'Cancelled' },
          },
        },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.product',
            sales: { $sum: '$items.quantity' },
          },
        },
        { $sort: { sales: -1 } },
        { $limit: 30 },
      ]),

      Review.aggregate([
        {
          $group: {
            _id: '$product',
            averageRating: { $avg: '$rating' },
            totalReviews: { $sum: 1 },
          },
        },
        {
          $match: {
            totalReviews: { $gte: 1 },
          },
        },
        {
          $sort: {
            averageRating: -1,
            totalReviews: -1,
          },
        },
        { $limit: 30 },
      ]),
    ]);

    // Fetch personal recommendation signals.
    let browsingHistory = [];
    let wishlistProducts = [];
    let recentOrders = [];

    if (userId) {
      [browsingHistory, wishlistProducts, recentOrders] =
        await Promise.all([
          BrowsingHistory.find({ user: userId })
            .sort({ viewedAt: -1 })
            .limit(50)
            .populate('product', 'category')
            .lean(),

          Wishlist.findOne({ user: userId })
            .populate('products', 'category')
            .lean(),

          Order.find({
            user: userId,
            createdAt: { $gte: recentPurchaseDate },
            orderStatus: { $ne: 'Cancelled' },
          })
            .populate('items.product', 'category')
            .lean(),
        ]);
    }

    // Recently purchased product IDs.
    const purchasedProductIds = new Set();
    const purchasedCategories = new Map();

    recentOrders.forEach((order) => {
      order.items.forEach((item) => {
        if (item.product?._id) {
          purchasedProductIds.add(item.product._id.toString());

          const category = item.product.category;

          if (category) {
            purchasedCategories.set(
              category,
              (purchasedCategories.get(category) || 0) + 1
            );
          }
        }
      });
    });

    // Identify the category of the latest viewed product.
    const latestViewedCategory =
      browsingHistory.find((record) => record.product?.category)
        ?.product?.category || null;

    // Store category and individual product scores.
    const wishlistIds = new Set();
    const categoryScores = new Map();

    // Wishlist preferences.
    wishlistProducts?.products?.forEach((product) => {
      if (product?._id) {
        wishlistIds.add(product._id.toString());

        if (product.category) {
          categoryScores.set(
            product.category,
            (categoryScores.get(product.category) || 0) + 35
          );
        }
      }
    });

    // Browsing preferences.
    browsingHistory.forEach((record, index) => {
      if (record.product?.category) {
        const category = record.product.category;

        const browsingScore = Math.max(30 - index * 0.5, 5);

        categoryScores.set(
          category,
          (categoryScores.get(category) || 0) + browsingScore
        );
      }
    });

    // Purchased category preferences.
    purchasedCategories.forEach((count, category) => {
      categoryScores.set(
        category,
        (categoryScores.get(category) || 0) + count * 12
      );
    });

    const preferredCategories = Array.from(categoryScores.keys());

    // Build individual product scores.
    const productScores = new Map();

    const addScore = (productId, score) => {
      if (!productId) return;

      const id = productId.toString();

      productScores.set(
        id,
        (productScores.get(id) || 0) + score
      );
    };

    // Trending products.
    trendingProducts.forEach((item, index) => {
      addScore(item._id, 30 - index);
    });

    // Best-selling products.
    bestSellingProducts.forEach((item, index) => {
      addScore(item._id, 25 - index);
    });

    // Top-rated products.
    topRatedProducts.forEach((item, index) => {
      addScore(item._id, 20 - index);
    });

    // Wishlist products.
    wishlistIds.forEach((id) => {
      addScore(id, 20);
    });

    // Individually browsed products.
    browsingHistory.forEach((record, index) => {
      if (record.product?._id) {
        addScore(
          record.product._id,
          Math.max(8 - index * 0.25, 1)
        );
      }
    });

    // Fetch eligible products.
    const candidateIds = Array.from(productScores.keys());

    const productFilter = {
      isActive: true,
      stock: { $gt: 0 },
      _id: { $nin: Array.from(purchasedProductIds) },
    };

    if (preferredCategories.length > 0 || candidateIds.length > 0) {
      productFilter.$or = [];

      if (preferredCategories.length > 0) {
        productFilter.$or.push({
          category: { $in: preferredCategories },
        });
      }

      if (candidateIds.length > 0) {
        productFilter.$or.push({
          _id: { $in: candidateIds },
        });
      }
    }

    let products = await Product.find(productFilter)
      .limit(100)
      .lean();

    // Calculate recommendation scores.
    products = products.map((product) => {
      const categoryScore =
        categoryScores.get(product.category) || 0;

      const activityScore =
        productScores.get(product._id.toString()) || 0;

      return {
        ...product,
        categoryPreferenceScore: categoryScore,
        recommendationScore: categoryScore + activityScore,
      };
    });

    // Sort recommendations.
    products.sort((a, b) => {
      if (userId && latestViewedCategory) {
        const aMatchesLatest =
          a.category === latestViewedCategory;

        const bMatchesLatest =
          b.category === latestViewedCategory;

        // Latest viewed category always comes first.
        if (aMatchesLatest !== bMatchesLatest) {
          return aMatchesLatest ? -1 : 1;
        }
      }

      // Then use accumulated category preferences.
      if (
        userId &&
        b.categoryPreferenceScore !== a.categoryPreferenceScore
      ) {
        return (
          b.categoryPreferenceScore -
          a.categoryPreferenceScore
        );
      }

      // Then use individual recommendation scores.
      if (b.recommendationScore !== a.recommendationScore) {
        return b.recommendationScore - a.recommendationScore;
      }

      // Higher-rated products win ties.
      if (b.rating !== a.rating) {
        return b.rating - a.rating;
      }

      return (
        new Date(b.updatedAt).getTime() -
        new Date(a.updatedAt).getTime()
      );
    });

    // Remove internal scoring fields.
    const recommendations = products
      .slice(0, RECOMMENDATION_LIMIT)
      .map(
        ({
          recommendationScore,
          categoryPreferenceScore,
          ...product
        }) => product
      );

    return res.status(200).json({
      success: true,
      personalized: Boolean(userId),
      count: recommendations.length,
      recommendations,
    });
  } catch (error) {
    console.error('Recommendation Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to generate product recommendations.',
    });
  }
});

export default router;
