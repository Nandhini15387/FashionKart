import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    brand: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: '',
    },

    price: {
      type: Number,
      required: true,
    },

    oldPrice: {
      type: Number,
      default: 0,
    },

    // Default product image.
    image: {
      type: String,
      required: true,
    },

    // Separate images for different product colors.
    colorImages: [
      {
        color: {
          type: String,
          required: true,
          trim: true,
        },

        image: {
          type: String,
          required: true,
          trim: true,
        },
      },
    ],

    category: {
      type: String,
      required: true,
    },

    sizes: {
      type: [String],
      default: ['S', 'M', 'L', 'XL'],
    },

    colors: {
      type: [String],
      default: [],
    },

    stock: {
      type: Number,
      default: 0,
    },

    rating: {
      type: Number,
      default: 0,
    },

    discount: {
      type: Number,
      default: 0,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Category-based recommendation queries.
productSchema.index({
  category: 1,
  isActive: 1,
  stock: 1,
});

// Popular and highly rated products.
productSchema.index({
  isActive: 1,
  stock: 1,
  rating: -1,
});

// Newest and trending products.
productSchema.index({
  isActive: 1,
  stock: 1,
  createdAt: -1,
});

const Product = mongoose.model('Product', productSchema);

export default Product;