import dotenv from 'dotenv';
import mongoose from 'mongoose';

import connectDB from './config/db.js';
import Product from './models/Product.js';

dotenv.config();

const products = [
  // MEN PRODUCTS
  {
    name: 'Casual Denim Jacket',
    brand: 'Roadster',
    description: 'Stylish casual denim jacket for everyday wear.',
    price: 1499,
    oldPrice: 2999,
    image: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=800',
    category: 'Men',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
   colors: ['Blue', 'Black', 'Light Blue'],

colorImages: [
  {
    color: 'Blue',
    image: 'https://www.3sixteen.com/cdn/shop/products/20210520-3sixteen-Denim-Jacket-washed-1_1200x.jpg?v=1621545699',
  },
  {
    color: 'Black',
    image:'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=800',
  },
  {
    color: 'Light Blue',
    image: 'https://ucpstatic.ebay.com/static-assets/image-crops/50/2024/12/white_bkg_02.jpg?crafterSite=sellercenter-uk',
  },
],
    stock: 50,
    rating: 4.5,
    discount: 50,
    isActive: true,
  },
  {
    name: 'Elegant Summer Dress',
    brand: 'StyleCast',
    description: 'Beautiful summer dress with an elegant design.',
    price: 1199,
    oldPrice: 2499,
    image: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=800',
    category: 'Women',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    colors: ['Pink', 'Yellow', 'Blue', 'Black'],
    stock: 50,
    rating: 4.4,
    discount: 52,
    isActive: true,
  },
  {
    name: 'Classic White Sneakers',
    brand: 'HRX',
    description: 'Comfortable and stylish everyday sneakers.',
    price: 1799,
    oldPrice: 3499,
    image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800',
    category: 'Men',
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['White', 'Black', 'Red'],
    stock: 50,
    rating: 4.3,
    discount: 49,
    isActive: true,
  },
  {
    name: 'Premium Handbag',
    brand: 'Lavie',
    description: 'Premium handbag for everyday fashion.',
    price: 999,
    oldPrice: 1999,
    image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=800',
    category: 'Women',
    sizes: ['Free Size'],
    colors: ['Black', 'Brown', 'Beige'],
    stock: 50,
    rating: 4.6,
    discount: 50,
    isActive: true,
  },

  // HOME PRODUCTS
  {
    name: 'Luxury Cotton Bedsheet Set',
    brand: 'HomeStyle',
    description: 'Soft and comfortable printed cotton bedsheet set.',
    price: 1299,
    oldPrice: 2499,
    image: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=800',
    category: 'Home',
    sizes: ['Double', 'King'],
    colors: ['White', 'Grey', 'Blue'],
    stock: 40,
    rating: 4.5,
    discount: 48,
    isActive: true,
  },
  {
    name: 'Modern Table Lamp',
    brand: 'DecorNest',
    description: 'Elegant modern table lamp for bedrooms and living rooms.',
    price: 899,
    oldPrice: 1599,
    image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=800',
    category: 'Home',
    sizes: ['Free Size'],
    colors: ['Black', 'White', 'Gold'],
    stock: 35,
    rating: 4.4,
    discount: 44,
    isActive: true,
  },
  {
    name: 'Decorative Cushion Covers',
    brand: 'CozyLiving',
    description: 'Beautiful decorative cushion covers for your sofa.',
    price: 499,
    oldPrice: 999,
    image: 'https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?w=800',
    category: 'Home',
    sizes: ['16x16', '18x18'],
    colors: ['Red', 'Blue', 'Grey', 'Cream'],
    stock: 60,
    rating: 4.3,
    discount: 50,
    isActive: true,
  },
  {
    name: 'Minimalist Wall Clock',
    brand: 'HomeDecor',
    description: 'Stylish minimalist wall clock for modern interiors.',
    price: 699,
    oldPrice: 1299,
    image: 'https://images.unsplash.com/photo-1563861826100-9cb868fdbe1c?w=800',
    category: 'Home',
    sizes: ['Free Size'],
    colors: ['Black', 'White', 'Brown'],
    stock: 30,
    rating: 4.2,
    discount: 46,
    isActive: true,
  },

  // KIDS PRODUCTS
  {
    name: 'Kids Casual T-Shirt',
    brand: 'LittleStyle',
    description: 'Comfortable cotton casual T-shirt for everyday activities.',
    price: 399,
    oldPrice: 799,
    image: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?w=800',
    category: 'Kids',
    sizes: ['2-3Y', '4-5Y', '6-7Y', '8-9Y'],
    colors: ['Blue', 'Red', 'Yellow', 'White'],
    stock: 50,
    rating: 4.5,
    discount: 50,
    isActive: true,
  },
  {
    name: 'Girls Floral Party Frock',
    brand: 'TinyTrends',
    description: 'Beautiful floral party frock for little girls.',
    price: 799,
    oldPrice: 1499,
    image: 'https://images.unsplash.com/photo-1518831959646-742c3a14ebf7?w=800',
    category: 'Kids',
    sizes: ['2-3Y', '4-5Y', '6-7Y', '8-9Y'],
    colors: ['Pink', 'Purple', 'Peach'],
    stock: 35,
    rating: 4.6,
    discount: 47,
    isActive: true,
  },
  {
    name: 'Kids Sport Sneakers',
    brand: 'MiniSteps',
    description: 'Lightweight and comfortable sneakers for active kids.',
    price: 699,
    oldPrice: 1299,
    image: 'https://images.unsplash.com/photo-1514989940723-e8e51635b782?w=800',
    category: 'Kids',
    sizes: ['1', '2', '3', '4', '5'],
    colors: ['Blue', 'Black', 'White'],
    stock: 45,
    rating: 4.4,
    discount: 46,
    isActive: true,
  },
  {
    name: 'Baby Cotton Romper',
    brand: 'BabyBloom',
    description: 'Soft breathable cotton romper for babies.',
    price: 449,
    oldPrice: 899,
    image: 'https://images.unsplash.com/photo-1519689680058-324335c77eba?w=800',
    category: 'Kids',
    sizes: ['0-3M', '3-6M', '6-12M', '12-18M'],
    colors: ['White', 'Pink', 'Blue'],
    stock: 40,
    rating: 4.7,
    discount: 50,
    isActive: true,
  },

  // BEAUTY PRODUCTS
  {
    name: 'Matte Finish Lipstick',
    brand: 'ColorGlow',
    description: 'Long-lasting matte lipstick with a smooth finish.',
    price: 499,
    oldPrice: 899,
    image: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=800',
    category: 'Beauty',
    sizes: ['Free Size'],
    colors: ['Red', 'Pink', 'Nude', 'Berry'],
    stock: 60,
    rating: 4.5,
    discount: 44,
    isActive: true,
  },
  {
    name: 'Vitamin C Face Serum',
    brand: 'GlowCare',
    description: 'Lightweight face serum for a refreshed skincare routine.',
    price: 699,
    oldPrice: 1199,
    image: 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=800',
    category: 'Beauty',
    sizes: ['30ml'],
    colors: [],
    stock: 45,
    rating: 4.6,
    discount: 42,
    isActive: true,
  },
  {
    name: 'Hydrating Face Moisturizer',
    brand: 'PureSkin',
    description: 'Daily hydrating moisturizer for soft and smooth skin.',
    price: 549,
    oldPrice: 999,
    image: 'https://images.unsplash.com/photo-1556229010-6c3f2c9ca5f8?w=800',
    category: 'Beauty',
    sizes: ['50ml', '100ml'],
    colors: [],
    stock: 50,
    rating: 4.4,
    discount: 45,
    isActive: true,
  },
  {
    name: 'Professional Makeup Kit',
    brand: 'BeautyBox',
    description: 'Complete makeup kit for everyday and party looks.',
    price: 1499,
    oldPrice: 2499,
    image: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?w=800',
    category: 'Beauty',
    sizes: ['Free Size'],
    colors: [],
    stock: 30,
    rating: 4.7,
    discount: 40,
    isActive: true,
  },
];

const seedProducts = async () => {
  try {
    await connectDB();

    for (const product of products) {
      await Product.findOneAndUpdate(
        { name: product.name },
        product,
        {
          upsert: true,
          returnDocument: 'after',
          runValidators: true,
        }
      );
    }

    console.log('Products added to MongoDB successfully!');

    const savedProducts = await Product.find();

    console.log('Total products:', savedProducts.length);

    savedProducts.forEach((product) => {
      console.log(product.name, 'Colors:', product.colors);
      console.log('ID:', product._id);
    });

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Product seeding failed:', error);

    await mongoose.disconnect();
    process.exit(1);
  }
};

seedProducts();