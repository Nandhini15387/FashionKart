import mongoose from 'mongoose';

const expoReceiptSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
    },

    deviceToken: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DeviceToken',
      default: null,
    },

    status: {
      type: String,
      enum: ['pending', 'delivered', 'failed', 'unknown'],
      default: 'pending',
    },

    errorMessage: {
      type: String,
      default: '',
    },

    checkedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    body: {
      type: String,
      required: true,
    },

    category: {
      type: String,
      enum: [
        'order',
        'payment',
        'shipping',
        'delivery',
        'price_drop',
        'back_in_stock',
        'promotion',
        'abandoned_cart',
        'general',
      ],
      default: 'general',
    },

    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    status: {
      type: String,
      enum: [
        'queued',
        'sent',
        'delivered',
        'failed',
        'unknown',
      ],
      default: 'queued',
    },

    isRead: {
      type: Boolean,
      default: false,
    },

    expoTicketId: {
      type: String,
      default: '',
    },

    expoReceiptId: {
      type: String,
      default: '',
    },

    expoReceipts: {
      type: [expoReceiptSchema],
      default: [],
    },

    errorMessage: {
      type: String,
      default: '',
    },

    sentAt: {
      type: Date,
      default: null,
    },

    deliveredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({
  user: 1,
  createdAt: -1,
});

notificationSchema.index({
  status: 1,
  createdAt: -1,
});

notificationSchema.index({
  'expoReceipts.status': 1,
  createdAt: 1,
});

const Notification = mongoose.model(
  'Notification',
  notificationSchema
);

export default Notification;