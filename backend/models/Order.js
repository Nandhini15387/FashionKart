import mongoose from 'mongoose';

const deliveryTimelineSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: '',
    },

    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const orderRequestSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['None', 'Requested', 'Approved', 'Rejected', 'Completed'],
      default: 'None',
    },

    reason: {
      type: String,
      default: '',
    },

    requestedAt: {
      type: Date,
    },

    resolvedAt: {
      type: Date,
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Product',
        },

        name: {
          type: String,
          required: true,
        },

        image: {
          type: String,
        },

        price: {
          type: Number,
          required: true,
        },

        size: {
          type: String,
          required: true,
        },

        color: {
          type: String,
          default: '',
        },

        quantity: {
          type: Number,
          required: true,
        },
      },
    ],

    totalAmount: {
      type: Number,
      required: true,
    },

    shippingAddress: {
      type: String,
      required: true,
    },

    paymentMethod: {
      type: String,
      enum: ['COD', 'Razorpay', 'Mock'],
      default: 'COD',
      index: true,
    },

    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed'],
      default: 'Pending',
      index: true,
    },

    // PAYMENT EXPIRY
    paymentExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },

    // STOCK RESERVATION TRACKING
    stockReservationStatus: {
      type: String,
      enum: ['Reserved', 'Consumed', 'Released'],
      default: 'Consumed',
      index: true,
    },

    orderStatus: {
      type: String,
      enum: [
        'Placed',
        'Confirmed',
        'Shipped',
        'Delivered',
        'Cancelled',
      ],
      default: 'Placed',
      index: true,
    },

    invoiceNumber: {
      type: String,
      unique: true,
      sparse: true,
      default: () =>
        `FK-${Date.now()}-${Math.random()
          .toString(36)
          .substring(2, 8)
          .toUpperCase()}`,
    },

    deliveryTimeline: {
      type: [deliveryTimelineSchema],
      default: function () {
        return [
          {
            status: 'Placed',
            description: 'Your order has been placed successfully.',
            timestamp: new Date(),
          },
        ];
      },
    },

    cancellationRequest: {
      type: orderRequestSchema,
      default: () => ({}),
    },

    returnRequest: {
      type: orderRequestSchema,
      default: () => ({}),
    },

    paymentReference: {
      type: String,
      default: '',
    },

    transactionId: {
      type: String,
      default: '',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ user: 1, createdAt: -1 });

orderSchema.index({
  user: 1,
  orderStatus: 1,
  createdAt: -1,
});

orderSchema.index({
  user: 1,
  paymentMethod: 1,
  createdAt: -1,
});

orderSchema.index({
  paymentMethod: 1,
  paymentStatus: 1,
  paymentExpiresAt: 1,
  stockReservationStatus: 1,
});

const Order = mongoose.model('Order', orderSchema);

export default Order;
