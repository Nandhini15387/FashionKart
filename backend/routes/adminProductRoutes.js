import express from 'express';
import mongoose from 'mongoose';

import Product from '../models/Product.js';
import Wishlist from '../models/Wishlist.js';

import adminMiddleware from '../middleware/adminMiddleware.js';
import authMiddleware from '../middleware/authMiddleware.js';

import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

// Protect all admin product routes.
router.use(authMiddleware);
router.use(adminMiddleware);

// UPDATE PRODUCT PRICE OR STOCK
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { price, stock } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    if (price === undefined && stock === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a price or stock value.',
      });
    }

    if (
      price !== undefined &&
      (!Number.isFinite(price) || price < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Price must be a valid non-negative number.',
      });
    }

    if (
      stock !== undefined &&
      (!Number.isInteger(stock) || stock < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Stock must be a non-negative whole number.',
      });
    }

    const product = await Product.findById(id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    const previousPrice = product.price;
    const previousStock = product.stock;

    if (price !== undefined) {
      product.price = price;
    }

    if (stock !== undefined) {
      product.stock = stock;
    }

    await product.save();

    // Find customers who have this product in their wishlist.
    const wishlists = await Wishlist.find({
      products: product._id,
    }).select('user');

    const priceDropped =
      price !== undefined && price < previousPrice;

    const backInStock =
      previousStock <= 0 &&
      product.stock > 0;

    // Notify wishlist customers about a price drop.
    if (priceDropped) {
      for (const wishlist of wishlists) {
        try {
          await sendPushNotification({
            userId: wishlist.user.toString(),
            title: 'Price Drop Alert! 🛍️',
            body: `${product.name} is now available for ₹${product.price}. Check it out!`,
            category: 'price_drop',
            data: {
              productId: product._id.toString(),
              screen: 'product',
            },
          });
        } catch (notificationError) {
          console.error(
            'Price drop notification error:',
            notificationError
          );
        }
      }
    }

    // Notify wishlist customers when the product is back in stock.
    if (backInStock) {
      for (const wishlist of wishlists) {
        try {
          await sendPushNotification({
            userId: wishlist.user.toString(),
            title: 'Back in Stock! 🎉',
            body: `${product.name} is available again. Shop now!`,
            category: 'back_in_stock',
            data: {
              productId: product._id.toString(),
              screen: 'product',
            },
          });
        } catch (notificationError) {
          console.error(
            'Back-in-stock notification error:',
            notificationError
          );
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Product updated successfully.',
      product,
      notifications: {
        priceDrop: priceDropped,
        backInStock,
        wishlistCustomers: wishlists.length,
      },
    });
  } catch (error) {
    console.error('Admin Update Product Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update product.',
    });
  }
});

export default router;