import mongoose from 'mongoose';

const paymentEventSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ['COD', 'Razorpay', 'Mock', 'mock'],
      required: true,
    },

    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    eventType: {
      type: String,
      required: true,
      trim: true,
    },

    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    paymentId: {
      type: String,
      default: null,
    },

    amount: {
      type: Number,
      default: 0,
      min: 0,
    },

    currency: {
      type: String,
      default: 'INR',
    },

    status: {
      type: String,
      enum: [
        'Pending',
        'Success',
        'Failed',
        'Refunded',
      ],
      default: 'Pending',
    },

    signatureVerified: {
      type: Boolean,
      default: false,
    },

    processedAt: {
      type: Date,
      default: null,
    },

    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

paymentEventSchema.index({
  order: 1,
  createdAt: -1,
});

paymentEventSchema.index({
  user: 1,
  createdAt: -1,
});

const PaymentEvent = mongoose.model(
  'PaymentEvent',
  paymentEventSchema
);

export default PaymentEvent;
