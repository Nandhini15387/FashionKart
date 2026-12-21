import express from 'express';
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';

import Address from '../models/Address.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import PaymentEvent from '../models/PaymentEvent.js';
import Product from '../models/Product.js';

import authMiddleware from '../middleware/authMiddleware.js';
import { sendPushNotification } from '../services/pushNotificationService.js';

const router = express.Router();

router.use(authMiddleware);

// BUY NOW - PLACE A COD ORDER FOR ONLY ONE SELECTED PRODUCT
// This endpoint never reads or modifies the shopping cart.
router.post('/buy-now', async (req, res) => {
  const session = await mongoose.startSession();

  let createdOrder = null;

  try {
    const {
      addressId,
      productId,
      size,
      color = '',
      quantity = 1,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(addressId)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid delivery address.',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product.',
      });
    }

    if (
      typeof size !== 'string' ||
      !size.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid product size.',
      });
    }

    if (
      typeof color !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product colour.',
      });
    }

    if (
      !Number.isInteger(Number(quantity)) ||
      Number(quantity) !== 1
    ) {
      return res.status(400).json({
        success: false,
        message: 'Buy Now currently supports one item per order.',
      });
    }

    await session.withTransaction(async () => {
      const address = await Address.findOne({
        _id: addressId,
        user: req.user.id,
      }).session(session);

      if (!address) {
        const error = new Error(
          'Delivery address not found.'
        );

        error.statusCode = 404;
        throw error;
      }

      const product = await Product.findOne({
        _id: productId,
        isActive: true,
      }).session(session);

      if (!product) {
        const error = new Error(
          'This product is no longer available.'
        );

        error.statusCode = 404;
        throw error;
      }

      if (
        Array.isArray(product.sizes) &&
        !product.sizes.includes(size.trim())
      ) {
        const error = new Error(
          'The selected size is not available.'
        );

        error.statusCode = 400;
        throw error;
      }

      const selectedColor = color.trim();

      if (
        Array.isArray(product.colors) &&
        product.colors.length > 0 &&
        !product.colors.some(
          (availableColor) =>
            availableColor.toLowerCase() ===
            selectedColor.toLowerCase()
        )
      ) {
        const error = new Error(
          'The selected colour is not available.'
        );

        error.statusCode = 400;
        throw error;
      }

      if (product.stock < 1) {
        const error = new Error(
          'This product is currently out of stock.'
        );

        error.statusCode = 409;
        error.stockConflict = true;
        throw error;
      }

      const currentPrice = Number(product.price);

      if (
        !Number.isFinite(currentPrice) ||
        currentPrice < 0
      ) {
        const error = new Error(
          'Invalid product price. Please contact support.'
        );

        error.statusCode = 400;
        throw error;
      }

      // Atomically deduct stock.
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
          'Stock changed while placing your order. Please try again.'
        );

        error.statusCode = 409;
        error.stockConflict = true;
        throw error;
      }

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

      const orderItems = [
        {
          product: product._id,
          name: product.name,
          image: product.image,
          price: currentPrice,
          size: size.trim(),
          color: selectedColor,
          quantity: 1,
        },
      ];

      const [order] = await Order.create(
        [
          {
            user: req.user.id,
            items: orderItems,
            totalAmount: currentPrice,
            shippingAddress,

            paymentMethod: 'COD',
            paymentStatus: 'Pending',

            stockReservationStatus: 'Consumed',

            orderStatus: 'Placed',

            deliveryTimeline: [
              {
                status: 'Placed',
                description:
                  'Your Buy Now order has been placed successfully.',
                timestamp: new Date(),
              },
            ],
          },
        ],
        { session }
      );

      await PaymentEvent.create(
        [
          {
            provider: 'COD',
            eventId: `COD-order-${order._id.toString()}`,
            eventType: 'COD_ORDER_PLACED',
            order: order._id,
            user: req.user.id,
            paymentId: null,
            amount: currentPrice,
            currency: 'INR',
            status: 'Pending',
            signatureVerified: false,
            processedAt: null,
            details: {
              paymentMethod: 'COD',
              purchaseType: 'BUY_NOW',
              orderStatus: 'Placed',
              paymentStatus: 'Pending',
              stockReservationStatus: 'Consumed',
              message:
                'Buy Now Cash on Delivery order successfully placed.',
            },
          },
        ],
        { session }
      );

      createdOrder = order;
    });

    if (createdOrder) {
      try {
        await sendPushNotification({
          userId: req.user.id,
          title: 'Order Confirmed! 🎉',
          body: `Your FashionKart Buy Now order has been placed successfully. Total: ₹${createdOrder.totalAmount}.`,
          category: 'order',
          data: {
            orderId: createdOrder._id.toString(),
            screen: 'orders',
          },
        });
      } catch (notificationError) {
        console.error(
          'Buy Now order notification error:',
          notificationError
        );
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Buy Now order placed successfully.',
      order: createdOrder,
    });
  } catch (error) {
    console.error('Buy Now order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      requiresReview: Boolean(error.stockConflict),
      message:
        error.message ||
        'Something went wrong while placing your order.',
    });
  } finally {
    await session.endSession();
  }
});

// PLACE ORDER WITH TRANSACTION, STOCK VALIDATION AND PRICE CHECK
router.post('/place', async (req, res) => {
  const session = await mongoose.startSession();

  let createdOrder = null;
  let reviewResult = null;

  try {
    const { addressId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(addressId)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid delivery address.',
      });
    }

    await session.withTransaction(async () => {
      const address = await Address.findOne({
        _id: addressId,
        user: req.user.id,
      }).session(session);

      if (!address) {
        const error = new Error('Delivery address not found.');
        error.statusCode = 404;
        throw error;
      }

      const cart = await Cart.findOne({
        user: req.user.id,
      }).session(session);

      if (!cart || cart.items.length === 0) {
        const error = new Error('Your cart is empty.');
        error.statusCode = 400;
        throw error;
      }

      const productIds = [
        ...new Set(cart.items.map((item) => item.product.toString())),
      ];

      const products = await Product.find({
        _id: { $in: productIds },
      }).session(session);

      const productMap = new Map(
        products.map((product) => [
          product._id.toString(),
          product,
        ])
      );

      const requiredStock = new Map();

      for (const item of cart.items) {
        const productId = item.product.toString();

        requiredStock.set(
          productId,
          (requiredStock.get(productId) || 0) + item.quantity
        );
      }

      const unavailableItems = [];
      const priceChanges = [];
      const availableItems = [];

      let updatedTotalAmount = 0;

      for (const item of cart.items) {
        const productId = item.product.toString();
        const product = productMap.get(productId);

        if (!product || !product.isActive) {
          unavailableItems.push({
            productId,
            name: product?.name || 'Unavailable product',
            quantity: item.quantity,
            reason: 'Product is no longer available.',
          });

          continue;
        }

        if (product.stock < requiredStock.get(productId)) {
          unavailableItems.push({
            productId,
            name: product.name,
            quantity: item.quantity,
            reason: 'Insufficient stock available.',
            availableStock: product.stock,
          });

          continue;
        }

        const currentPrice = product.price;
        const oldPrice = item.priceAtAdd;

        if (
          oldPrice !== undefined &&
          oldPrice !== null &&
          Number(oldPrice) !== Number(currentPrice)
        ) {
          priceChanges.push({
            productId,
            name: product.name,
            oldPrice: Number(oldPrice),
            newPrice: Number(currentPrice),
            quantity: item.quantity,
          });
        }

        const subtotal = currentPrice * item.quantity;

        updatedTotalAmount += subtotal;

        availableItems.push({
          productId,
          name: product.name,
          image: product.image,
          size: item.size,
          color: item.color || '',
          quantity: item.quantity,
          price: currentPrice,
          subtotal,
        });
      }

      if (
        unavailableItems.length > 0 ||
        priceChanges.length > 0
      ) {
        reviewResult = {
          success: false,
          requiresReview: true,
          message:
            'Some products or prices have changed. Please review your cart before placing the order.',
          priceChanges,
          unavailableItems,
          availableItems,
          updatedTotalAmount,
        };

        return;
      }

      // Deduct stock atomically.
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
            'Stock changed while placing your order. Please review your cart.'
          );

          error.statusCode = 409;
          error.stockConflict = true;

          throw error;
        }
      }

      const orderItems = cart.items.map((item) => {
        const product = productMap.get(item.product.toString());

        return {
          product: product._id,
          name: product.name,
          image: product.image,
          price: product.price,
          size: item.size,
          color: item.color || '',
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
            totalAmount: updatedTotalAmount,
            shippingAddress,

            paymentMethod: 'COD',
            paymentStatus: 'Pending',

            stockReservationStatus: 'Consumed',

            orderStatus: 'Placed',

            deliveryTimeline: [
              {
                status: 'Placed',
                description: 'Your order has been placed successfully.',
                timestamp: new Date(),
              },
            ],
          },
        ],
        { session }
      );

      await PaymentEvent.create(
        [
          {
            provider: 'COD',
            eventId: `COD-order-${order._id.toString()}`,
            eventType: 'COD_ORDER_PLACED',
            order: order._id,
            user: req.user.id,
            paymentId: null,
            amount: updatedTotalAmount,
            currency: 'INR',
            status: 'Pending',
            signatureVerified: false,
            processedAt: null,
            details: {
              paymentMethod: 'COD',
              orderStatus: 'Placed',
              paymentStatus: 'Pending',
              stockReservationStatus: 'Consumed',
              message: 'Cash on Delivery order successfully placed.',
            },
          },
        ],
        { session }
      );

      createdOrder = order;

      cart.items = [];

      await cart.save({ session });
    });

    if (reviewResult) {
      return res.status(409).json(reviewResult);
    }

    if (createdOrder) {
      try {
        await sendPushNotification({
          userId: req.user.id,
          title: 'Order Confirmed! 🎉',
          body: `Your FashionKart order has been placed successfully. Total: ₹${createdOrder.totalAmount}.`,
          category: 'order',
          data: {
            orderId: createdOrder._id.toString(),
            screen: 'orders',
          },
        });
      } catch (notificationError) {
        console.error(
          'Order confirmation notification error:',
          notificationError
        );
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully.',
      order: createdOrder,
    });
  } catch (error) {
    console.error('Place order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      requiresReview: Boolean(error.stockConflict),
      message:
        error.message || 'Something went wrong while placing your order.',
    });
  } finally {
    await session.endSession();
  }
});

// GET USER ORDERS WITH SERVER-SIDE PAGINATION, SORTING AND FILTERING
router.get('/', async (req, res) => {
  try {
    const {
      page = '1',
      limit = '10',
      sortBy = 'createdAt',
      sortOrder = 'desc',
      status,
      paymentMethod,
      fromDate,
      toDate,
    } = req.query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 50
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid pagination values. Limit must be between 1 and 50.',
      });
    }

    const allowedSortFields = [
      'createdAt',
      'updatedAt',
      'totalAmount',
      'orderStatus',
      'paymentStatus',
    ];

    if (!allowedSortFields.includes(sortBy)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sorting field.',
      });
    }

    if (!['asc', 'desc'].includes(sortOrder)) {
      return res.status(400).json({
        success: false,
        message: 'Sort order must be asc or desc.',
      });
    }

    const filter = {
      user: req.user.id,
    };

    if (status) {
      filter.orderStatus = status;
    }

    if (paymentMethod) {
      filter.paymentMethod = paymentMethod;
    }

    if (fromDate || toDate) {
      filter.createdAt = {};

      if (fromDate) {
        const startDate = new Date(fromDate);

        if (Number.isNaN(startDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: 'Invalid start date.',
          });
        }

        filter.createdAt.$gte = startDate;
      }

      if (toDate) {
        const endDate = new Date(toDate);

        if (Number.isNaN(endDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: 'Invalid end date.',
          });
        }

        endDate.setUTCHours(23, 59, 59, 999);

        filter.createdAt.$lte = endDate;
      }

      if (
        filter.createdAt.$gte &&
        filter.createdAt.$lte &&
        filter.createdAt.$gte > filter.createdAt.$lte
      ) {
        return res.status(400).json({
          success: false,
          message: 'Start date cannot be after end date.',
        });
      }
    }

    const skip = (pageNumber - 1) * limitNumber;

    const sortDirection = sortOrder === 'asc' ? 1 : -1;

    const sortOptions = {
      [sortBy]: sortDirection,
    };

    const [orders, totalOrders] = await Promise.all([
      Order.find(filter)
        .sort(sortOptions)
        .skip(skip)
        .limit(limitNumber)
        .lean(),

      Order.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalOrders / limitNumber);

    return res.status(200).json({
      success: true,
      orders,
      pagination: {
        currentPage: pageNumber,
        limit: limitNumber,
        totalOrders,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      },
      filters: {
        status: status || null,
        paymentMethod: paymentMethod || null,
        fromDate: fromDate || null,
        toDate: toDate || null,
      },
      sorting: {
        sortBy,
        sortOrder,
      },
    });
  } catch (error) {
    console.error('Get orders error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch orders.',
    });
  }
});

// DOWNLOAD PDF INVOICE FOR A USER'S ORDER
router.get('/:id/invoice', async (req, res) => {
  try {
    console.log('INVOICE ROUTE REACHED:', req.params.id);

    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findOne({
      _id: id,
      user: req.user.id,
    }).lean();

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const invoiceNumber =
      order.invoiceNumber ||
      `FK-${order._id.toString().slice(-8).toUpperCase()}`;

    const filename = `FashionKart-Invoice-${invoiceNumber.replace(
      /[^a-zA-Z0-9-_]/g,
      ''
    )}.pdf`;

    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      bufferPages: true,
    });

    const pdfChunks = [];

    const pdfPromise = new Promise((resolve, reject) => {
      doc.on('data', (chunk) => pdfChunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(pdfChunks)));
      doc.on('error', reject);
    });

    const pageWidth = doc.page.width;
    const left = 50;
    const right = pageWidth - 50;

    const formatAmount = (amount) =>
      `INR ${Number(amount || 0).toFixed(2)}`;

    const addLine = (y) => {
      doc
        .moveTo(left, y)
        .lineTo(right, y)
        .strokeColor('#dddddd')
        .stroke();
    };

    doc
      .font('Helvetica-Bold')
      .fontSize(25)
      .fillColor('#222222')
      .text('FASHIONKART', left, 50);

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#666666')
      .text('ORDER INVOICE', left, 82);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#222222')
      .text(`Invoice No: ${invoiceNumber}`, 300, 55, {
        width: right - 300,
        align: 'right',
      });

    doc
      .font('Helvetica')
      .fontSize(10)
      .text(
        `Invoice Date: ${
          order.createdAt
            ? new Date(order.createdAt).toLocaleDateString('en-IN')
            : 'N/A'
        }`,
        300,
        73,
        {
          width: right - 300,
          align: 'right',
        }
      );

    addLine(110);

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#222222')
      .text('ORDER INFORMATION', left, 130);

    doc.font('Helvetica').fontSize(10);

    doc.text(`Order ID: ${order._id}`, left, 153);

    doc.text(`Order Status: ${order.orderStatus || 'N/A'}`, left, 170);

    doc.text(
      `Payment Method: ${order.paymentMethod || 'N/A'}`,
      left,
      187
    );

    doc.text(
      `Payment Status: ${order.paymentStatus || 'N/A'}`,
      300,
      153
    );

    doc.text(
      `Transaction ID: ${order.transactionId || 'Not available'}`,
      300,
      170,
      {
        width: right - 300,
      }
    );

    doc.text(
      `Payment Reference: ${order.paymentReference || 'Not available'}`,
      300,
      187,
      {
        width: right - 300,
      }
    );

    addLine(215);

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#222222')
      .text('DELIVERY ADDRESS', left, 235);

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#444444')
      .text(order.shippingAddress || 'Address not available', left, 255, {
        width: right - left,
        lineGap: 3,
      });

    const addressBottom = doc.y;

    addLine(addressBottom + 15);

    let tableY = addressBottom + 35;

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#222222')
      .text('ORDERED PRODUCTS', left, tableY);

    tableY += 30;

    const columns = {
      product: left,
      size: 285,
      color: 345,
      quantity: 405,
      price: 455,
      total: 510,
    };

    const drawTableHeader = () => {
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#ffffff')
        .rect(left, tableY, right - left, 22)
        .fill('#333333');

      doc.fillColor('#ffffff');

      doc.text('Product', columns.product + 5, tableY + 7, {
        width: 115,
      });

      doc.text('Size', columns.size, tableY + 7, {
        width: 50,
      });

      doc.text('Color', columns.color, tableY + 7, {
        width: 55,
      });

      doc.text('Qty', columns.quantity, tableY + 7, {
        width: 35,
      });

      doc.text('Price', columns.price, tableY + 7, {
        width: 50,
      });

      doc.text('Total', columns.total, tableY + 7, {
        width: 40,
      });

      tableY += 22;
    };

    drawTableHeader();

    for (const item of order.items || []) {
      const productName = item.name || 'Product';

      const rowHeight = Math.max(
        32,
        doc.heightOfString(productName, {
          width: 110,
          font: 'Helvetica',
          fontSize: 8,
        }) + 16
      );

      if (tableY + rowHeight > doc.page.height - 100) {
        doc.addPage();
        tableY = 50;
        drawTableHeader();
      }

      const subtotal =
        Number(item.price || 0) * Number(item.quantity || 0);

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#333333');

      doc.text(productName, columns.product + 5, tableY + 8, {
        width: 110,
      });

      doc.text(item.size || '-', columns.size, tableY + 8, {
        width: 50,
      });

      doc.text(item.color || '-', columns.color, tableY + 8, {
        width: 55,
      });

      doc.text(String(item.quantity || 0), columns.quantity, tableY + 8, {
        width: 35,
      });

      doc.text(formatAmount(item.price), columns.price, tableY + 8, {
        width: 50,
      });

      doc.text(formatAmount(subtotal), columns.total, tableY + 8, {
        width: 40,
      });

      tableY += rowHeight;

      addLine(tableY);
      tableY += 5;
    }

    tableY += 15;

    if (tableY > doc.page.height - 100) {
      doc.addPage();
      tableY = 60;
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor('#222222')
      .text(
        `Grand Total: ${formatAmount(order.totalAmount)}`,
        left,
        tableY,
        {
          width: right - left,
          align: 'right',
        }
      );

    tableY += 45;

    if (
      order.deliveryTimeline &&
      order.deliveryTimeline.length > 0
    ) {
      if (tableY > doc.page.height - 140) {
        doc.addPage();
        tableY = 50;
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#222222')
        .text('DELIVERY TIMELINE', left, tableY);

      tableY += 25;

      for (const event of order.deliveryTimeline) {
        if (tableY > doc.page.height - 70) {
          doc.addPage();
          tableY = 50;
        }

        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(event.status || 'Update', left, tableY);

        doc
          .font('Helvetica')
          .fontSize(8)
          .text(
            event.description || '',
            left + 100,
            tableY,
            {
              width: right - left - 100,
            }
          );

        tableY = Math.max(tableY + 20, doc.y + 8);
      }
    }

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#777777')
      .text(
        'Thank you for shopping with FashionKart!',
        left,
        doc.page.height - 55,
        {
          width: right - left,
          align: 'center',
        }
      );

    doc.end();

    const pdfBuffer = await pdfPromise;

    console.log('PDF GENERATED:', {
      size: pdfBuffer.length,
      signature: pdfBuffer.subarray(0, 5).toString('ascii'),
    });

    if (
      !Buffer.isBuffer(pdfBuffer) ||
      pdfBuffer.length < 5 ||
      pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new Error('Generated invoice is not a valid PDF file.');
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    );
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Cache-Control', 'private, no-store');

    return res.end(pdfBuffer);
  } catch (error) {
    console.error('Download invoice error:', error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: 'Failed to generate the PDF invoice.',
      });
    }

    res.destroy(error);
  }
});

// CANCEL ORDER AND RESTORE PRODUCT STOCK EXACTLY ONCE
router.put('/cancel/:id', async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    let cancelledOrder = null;
    let stockWasRestored = false;

    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: id,
        user: req.user.id,
      }).session(session);

      if (!order) {
        const error = new Error('Order not found.');
        error.statusCode = 404;
        throw error;
      }

      if (
        order.orderStatus === 'Shipped' ||
        order.orderStatus === 'Delivered' ||
        order.orderStatus === 'Cancelled'
      ) {
        const error = new Error('This order cannot be cancelled.');
        error.statusCode = 400;
        throw error;
      }

      const previousReservationStatus =
        order.stockReservationStatus || 'Consumed';

      if (
        !['Reserved', 'Consumed', 'Released'].includes(
          previousReservationStatus
        )
      ) {
        const error = new Error(
          'Invalid stock reservation status. Please contact support.'
        );

        error.statusCode = 409;
        throw error;
      }

      const reservationFilter =
        previousReservationStatus === 'Consumed'
          ? {
              $or: [
                { stockReservationStatus: 'Consumed' },
                { stockReservationStatus: { $exists: false } },
              ],
            }
          : {
              stockReservationStatus: previousReservationStatus,
            };

      const updatedOrder = await Order.findOneAndUpdate(
        {
          _id: id,
          user: req.user.id,
          orderStatus: order.orderStatus,
          ...reservationFilter,
        },
        {
          $set: {
            orderStatus: 'Cancelled',
            stockReservationStatus: 'Released',
          },
          $push: {
            deliveryTimeline: {
              status: 'Cancelled',
              description:
                'Your order was cancelled successfully.',
              timestamp: new Date(),
            },
          },
        },
        {
          new: true,
          session,
        }
      );

      if (!updatedOrder) {
        const error = new Error(
          'Order status changed. Please refresh and try again.'
        );

        error.statusCode = 409;
        throw error;
      }

      if (previousReservationStatus !== 'Released') {
        const stockToRestore = new Map();

        for (const item of order.items) {
          if (!item.product) {
            continue;
          }

          const productId = item.product.toString();

          stockToRestore.set(
            productId,
            (stockToRestore.get(productId) || 0) +
              Number(item.quantity)
          );
        }

        for (const [productId, quantity] of stockToRestore.entries()) {
          const restoredProduct = await Product.updateOne(
            {
              _id: productId,
            },
            {
              $inc: {
                stock: quantity,
              },
            },
            {
              session,
            }
          );

          if (restoredProduct.matchedCount !== 1) {
            throw new Error(
              `Unable to restore stock for product ${productId}. The cancellation transaction has been rolled back.`
            );
          }
        }

        stockWasRestored = true;
      }

      cancelledOrder = updatedOrder;
    });

    if (cancelledOrder) {
      try {
        await sendPushNotification({
          userId: req.user.id,
          title: 'Order Cancelled',
          body: stockWasRestored
            ? 'Your FashionKart order has been cancelled successfully. The product stock has been restored.'
            : 'Your FashionKart order has been cancelled successfully.',
          category: 'order',
          data: {
            orderId: cancelledOrder._id.toString(),
            orderStatus: 'Cancelled',
            screen: 'orders',
          },
        });
      } catch (notificationError) {
        console.error(
          'Order cancellation notification error:',
          notificationError
        );
      }
    }

    return res.status(200).json({
      success: true,
      message: stockWasRestored
        ? 'Order cancelled and product stock restored successfully.'
        : 'Order cancelled successfully. Stock had already been released.',
      order: cancelledOrder,
    });
  } catch (error) {
    console.error('Cancel order error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to cancel order.',
    });
  } finally {
    await session.endSession();
  }
});

export default router;