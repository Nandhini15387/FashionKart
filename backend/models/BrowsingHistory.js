import mongoose from 'mongoose';

const browsingHistorySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },

    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate product entries for the same user.
browsingHistorySchema.index(
  { user: 1, product: 1 },
  { unique: true }
);

// Quickly retrieve the latest 50 viewed products.
browsingHistorySchema.index(
  { user: 1, viewedAt: -1 }
);

// Support product activity lookups.
browsingHistorySchema.index(
  { product: 1, viewedAt: -1 }
);

const BrowsingHistory = mongoose.model(
  'BrowsingHistory',
  browsingHistorySchema
);

export default BrowsingHistory;