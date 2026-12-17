import mongoose from 'mongoose';

const notificationPreferenceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },

    order: {
      type: Boolean,
      default: true,
    },

    payment: {
      type: Boolean,
      default: true,
    },

    shipping: {
      type: Boolean,
      default: true,
    },

    delivery: {
      type: Boolean,
      default: true,
    },

    price_drop: {
      type: Boolean,
      default: true,
    },

    back_in_stock: {
      type: Boolean,
      default: true,
    },

    promotion: {
      type: Boolean,
      default: true,
    },

    abandoned_cart: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

const NotificationPreference = mongoose.model(
  'NotificationPreference',
  notificationPreferenceSchema
);

export default NotificationPreference;