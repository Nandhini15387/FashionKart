import express from 'express';
import mongoose from 'mongoose';

import { getIO } from '../config/socket.js';
import authMiddleware from '../middleware/authMiddleware.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';

const router = express.Router();

router.use(authMiddleware);

// Compare product variants.
const sameVariant = (item, productId, size, color = '') =>
  item.product.toString() === productId &&
  item.size === size &&
  (item.color || '') === color;

// Run cart modifications inside a MongoDB transaction.
const runCartTransaction = async (userId, operation) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      let cart = await Cart.findOne({ user: userId }).session(session);

      if (!cart) {
        [cart] = await Cart.create(
          [{ user: userId, items: [], savedForLater: [] }],
          { session }
        );
      }

      result = await operation(cart, session);

      await cart.save({ session });
    });

    return result;
  } finally {
    await session.endSession();
  }
};

// Notify all devices belonging to the user.
const notifyCartUpdated = (userId) => {
  try {
    getIO().to(`user:${userId}`).emit('cart:updated');
  } catch (error) {
    console.log('Cart socket notification:', error.message);
  }
};

// Validate a product variant inside the transaction.
const validateProductVariant = async (
  productId,
  size,
  color = '',
  session
) => {
  if (!productId || !size || !mongoose.Types.ObjectId.isValid(productId)) {
    throw new Error('Valid product ID and size are required.');
  }

  const productQuery = Product.findOne({
    _id: productId,
    isActive: true,
  });

  const product = session
    ? await productQuery.session(session)
    : await productQuery;

  if (!product) {
    throw new Error('Product not found.');
  }

  if (!product.sizes.includes(size)) {
    throw new Error('Invalid product size.');
  }

  if (color && !(product.colors || []).includes(color)) {
    throw new Error('Invalid product color.');
  }

  return product;
};

// Calculate the total quantity of a product across all variants.
const getProductCartQuantity = (cart, productId) => {
  return cart.items.reduce((total, item) => {
    if (item.product.toString() === productId) {
      return total + item.quantity;
    }

    return total;
  }, 0);
};

// GET USER CART
router.get('/', async (req, res) => {
  try {
    const cart = await Cart.findOne({
      user: req.user.id,
    })
      .populate('items.product')
      .populate('savedForLater.product');

    if (!cart) {
      return res.json({
        success: true,
        items: [],
        savedForLater: [],
        totalAmount: 0,
        totalItems: 0,
      });
    }

    const formatItems = (items) =>
      items
        .filter((item) => item.product && item.product.isActive)
        .map((item) => ({
          product: item.product,
          size: item.size,
          color: item.color || '',
          quantity: item.quantity,
          priceAtAdd: item.priceAtAdd,
          subtotal: item.product.price * item.quantity,
        }));

    const items = formatItems(cart.items);
    const savedForLater = formatItems(cart.savedForLater);

    const totalAmount = items.reduce(
      (total, item) => total + item.subtotal,
      0
    );

    const totalItems = items.reduce(
      (total, item) => total + item.quantity,
      0
    );

    return res.json({
      success: true,
      items,
      savedForLater,
      totalAmount,
      totalItems,
    });
  } catch (error) {
    console.error('Get Cart Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch cart.',
    });
  }
});

// ADD PRODUCT TO CART
router.post('/add', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
      quantity = 1,
    } = req.body;

    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be a positive integer.',
      });
    }

    const result = await runCartTransaction(
      req.user.id,
      async (cart, session) => {
        const product = await validateProductVariant(
          productId,
          size,
          color,
          session
        );

        const existingItem = cart.items.find((item) =>
          sameVariant(item, productId, size, color)
        );

        const totalProductQuantity = getProductCartQuantity(
          cart,
          productId
        );

        const newTotalProductQuantity =
          totalProductQuantity + quantity;

        if (newTotalProductQuantity > product.stock) {
          throw new Error('Requested quantity exceeds available stock.');
        }

        const newVariantQuantity = existingItem
          ? existingItem.quantity + quantity
          : quantity;

        if (existingItem) {
          existingItem.quantity = newVariantQuantity;
        } else {
          cart.items.push({
            product: productId,
            size,
            color,
            quantity,
            priceAtAdd: product.price,
          });
        }

        return { quantity: newVariantQuantity };
      }
    );

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Product added to cart successfully.',
      quantity: result.quantity,
    });
  } catch (error) {
    console.error('Add Cart Error:', error);

    return res.status(
      error.message === 'Product not found.' ? 404 : 400
    ).json({
      success: false,
      message: error.message || 'Unable to add product to cart.',
    });
  }
});

// REORDER PREVIOUS ORDER
router.post('/reorder/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    // Only the owner of the order can reorder it.
    const order = await Order.findOne({
      _id: orderId,
      user: req.user.id,
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (!order.items || order.items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'This order has no products to reorder.',
      });
    }

    const result = await runCartTransaction(
      req.user.id,
      async (cart, session) => {
        const addedItems = [];
        const skippedItems = [];

        const addedQuantityByProduct = new Map();

        for (const orderedItem of order.items) {
          const productId = orderedItem.product
            ? orderedItem.product.toString()
            : '';

          const size = orderedItem.size;
          const color = orderedItem.color || '';
          const quantity = orderedItem.quantity;

          const itemName = orderedItem.name || 'Product';

          if (
            !productId ||
            !mongoose.Types.ObjectId.isValid(productId) ||
            !size ||
            !Number.isInteger(quantity) ||
            quantity < 1
          ) {
            skippedItems.push({
              name: itemName,
              reason: 'Invalid or incomplete product information.',
            });

            continue;
          }

          const product = await Product.findOne({
            _id: productId,
            isActive: true,
          }).session(session);

          if (!product) {
            skippedItems.push({
              name: itemName,
              reason: 'Product is no longer available.',
            });

            continue;
          }

          if (!product.sizes.includes(size)) {
            skippedItems.push({
              name: itemName,
              reason: `Size ${size} is no longer available.`,
            });

            continue;
          }

          if (
            color &&
            !(product.colors || []).includes(color)
          ) {
            skippedItems.push({
              name: itemName,
              reason: `Colour ${color} is no longer available.`,
            });

            continue;
          }

          const alreadyInCart = getProductCartQuantity(
            cart,
            productId
          );

          const alreadyAdded = addedQuantityByProduct.get(
            productId
          ) || 0;

          if (
            alreadyInCart + alreadyAdded + quantity >
            product.stock
          ) {
            skippedItems.push({
              name: itemName,
              reason: 'Insufficient stock for the requested quantity.',
            });

            continue;
          }

          const existingItem = cart.items.find((item) =>
            sameVariant(item, productId, size, color)
          );

          if (existingItem) {
            existingItem.quantity += quantity;
          } else {
            cart.items.push({
              product: productId,
              size,
              color,
              quantity,
              priceAtAdd: product.price,
            });
          }

          addedQuantityByProduct.set(
            productId,
            alreadyAdded + quantity
          );

          addedItems.push({
            name: product.name,
            quantity,
            currentPrice: product.price,
          });
        }

        return {
          addedItems,
          skippedItems,
        };
      }
    );

    if (result.addedItems.length > 0) {
      notifyCartUpdated(req.user.id);
    }

    return res.json({
      success: true,
      message:
        result.addedItems.length > 0
          ? 'Available products have been added to your cart.'
          : 'No products from this order could be added.',
      addedItems: result.addedItems,
      skippedItems: result.skippedItems,
      addedCount: result.addedItems.length,
      skippedCount: result.skippedItems.length,
    });
  } catch (error) {
    console.error('Reorder Error:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to reorder this order.',
    });
  }
});

// UPDATE PRODUCT QUANTITY
router.put('/update', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
      quantity,
    } = req.body;

    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be a positive integer.',
      });
    }

    await runCartTransaction(req.user.id, async (cart, session) => {
      const product = await validateProductVariant(
        productId,
        size,
        color,
        session
      );

      const item = cart.items.find((item) =>
        sameVariant(item, productId, size, color)
      );

      if (!item) {
        throw new Error('Cart item not found.');
      }

      const currentProductQuantity = getProductCartQuantity(
        cart,
        productId
      );

      const newTotalProductQuantity =
        currentProductQuantity - item.quantity + quantity;

      if (newTotalProductQuantity > product.stock) {
        throw new Error('Requested quantity exceeds available stock.');
      }

      item.quantity = quantity;
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Cart quantity updated successfully.',
    });
  } catch (error) {
    console.error('Update Cart Error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to update cart.',
    });
  }
});

// REMOVE PRODUCT FROM CART
router.delete('/remove', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
    } = req.body;

    if (!productId || !size || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid product ID and size are required.',
      });
    }

    await runCartTransaction(req.user.id, async (cart) => {
      const originalLength = cart.items.length;

      cart.items = cart.items.filter(
        (item) => !sameVariant(item, productId, size, color)
      );

      if (cart.items.length === originalLength) {
        throw new Error('Cart item not found.');
      }
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Product removed from cart successfully.',
    });
  } catch (error) {
    console.error('Remove Cart Error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to remove product.',
    });
  }
});

// SAVE PRODUCT FOR LATER
router.post('/save-for-later', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
    } = req.body;

    await runCartTransaction(req.user.id, async (cart, session) => {
      await validateProductVariant(
        productId,
        size,
        color,
        session
      );

      const itemIndex = cart.items.findIndex((item) =>
        sameVariant(item, productId, size, color)
      );

      if (itemIndex === -1) {
        throw new Error('Cart item not found.');
      }

      const [item] = cart.items.splice(itemIndex, 1);

      const existingSavedItem = cart.savedForLater.find((saved) =>
        sameVariant(saved, productId, size, color)
      );

      if (existingSavedItem) {
        existingSavedItem.quantity += item.quantity;
      } else {
        cart.savedForLater.push(item);
      }
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Product saved for later successfully.',
    });
  } catch (error) {
    console.error('Save For Later Error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to save product.',
    });
  }
});

// MOVE SAVED PRODUCT BACK TO CART
router.post('/move-to-cart', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
    } = req.body;

    await runCartTransaction(req.user.id, async (cart, session) => {
      const product = await validateProductVariant(
        productId,
        size,
        color,
        session
      );

      const savedIndex = cart.savedForLater.findIndex((item) =>
        sameVariant(item, productId, size, color)
      );

      if (savedIndex === -1) {
        throw new Error('Saved product not found.');
      }

      const savedItem = cart.savedForLater[savedIndex];

      const currentProductQuantity = getProductCartQuantity(
        cart,
        productId
      );

      const newTotalProductQuantity =
        currentProductQuantity + savedItem.quantity;

      if (newTotalProductQuantity > product.stock) {
        throw new Error('Requested quantity exceeds available stock.');
      }

      const [itemToMove] = cart.savedForLater.splice(savedIndex, 1);

      const existingItem = cart.items.find((item) =>
        sameVariant(item, productId, size, color)
      );

      if (existingItem) {
        existingItem.quantity += itemToMove.quantity;
      } else {
        cart.items.push({
          product: productId,
          size,
          color,
          quantity: itemToMove.quantity,
          priceAtAdd: product.price,
        });
      }
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Product moved to cart successfully.',
    });
  } catch (error) {
    console.error('Move To Cart Error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to move product.',
    });
  }
});

// REMOVE PRODUCT FROM SAVED LIST
router.delete('/saved/remove', async (req, res) => {
  try {
    const {
      productId,
      size,
      color = '',
    } = req.body;

    if (!productId || !size || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid product ID and size are required.',
      });
    }

    await runCartTransaction(req.user.id, async (cart) => {
      const originalLength = cart.savedForLater.length;

      cart.savedForLater = cart.savedForLater.filter(
        (item) => !sameVariant(item, productId, size, color)
      );

      if (cart.savedForLater.length === originalLength) {
        throw new Error('Saved product not found.');
      }
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Saved product removed successfully.',
    });
  } catch (error) {
    console.error('Remove Saved Product Error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Unable to remove saved product.',
    });
  }
});

// ACCEPT CART PRICE AND STOCK CHANGES
router.post('/review-changes/accept', async (req, res) => {
  try {
    await runCartTransaction(req.user.id, async (cart, session) => {
      const productIds = [
        ...new Set(cart.items.map((item) => item.product.toString())),
      ];

      const products = await Product.find({
        _id: { $in: productIds },
      }).session(session);

      const productMap = new Map(
        products.map((product) => [product._id.toString(), product])
      );

      const requiredStock = new Map();

      for (const item of cart.items) {
        const productId = item.product.toString();

        requiredStock.set(
          productId,
          (requiredStock.get(productId) || 0) + item.quantity
        );
      }

      // Remove unavailable products and products with insufficient stock.
      cart.items = cart.items.filter((item) => {
        const productId = item.product.toString();
        const product = productMap.get(productId);

        return (
          product &&
          product.isActive &&
          product.stock >= requiredStock.get(productId)
        );
      });

      // Update accepted prices.
      for (const item of cart.items) {
        const product = productMap.get(item.product.toString());

        item.priceAtAdd = product.price;
      }
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Cart changes accepted. Your cart has been updated.',
    });
  } catch (error) {
    console.error('Accept Cart Changes Error:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to update cart changes.',
    });
  }
});

// CLEAR ENTIRE CART
router.delete('/clear', async (req, res) => {
  try {
    await runCartTransaction(req.user.id, async (cart) => {
      cart.items = [];
      cart.savedForLater = [];
    });

    notifyCartUpdated(req.user.id);

    return res.json({
      success: true,
      message: 'Cart cleared successfully.',
    });
  } catch (error) {
    console.error('Clear Cart Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to clear cart.',
    });
  }
});

export default router;