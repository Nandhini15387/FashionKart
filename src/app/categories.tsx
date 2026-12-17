import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { API_URL } from '@/services/api';

type Category = {
  _id: string;
  name: string;
  image: string;
  slug: string;
};

type Product = {
  _id: string;
  name: string;
  brand: string;
  price: number;
  oldPrice: number;
  image: string;
  averageRating: number;
  totalReviews: number;
};

export default function CategoriesScreen() {
  const router = useRouter();

  const { theme } = useAppTheme();
  const colors = theme.colors;
  const styles = createStyles(colors);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');

  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // SAFELY PARSE API RESPONSE
  const parseResponse = async (response: Response) => {
    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        `Invalid server response. Check API endpoint. Response: ${responseText.slice(0, 150)}`
      );
    }

    if (!response.ok) {
      throw new Error(data.message || 'Something went wrong.');
    }

    return data;
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  // FETCH ALL CATEGORIES
  const fetchCategories = async () => {
    try {
      const response = await fetch(`${API_URL}/api/categories`);

      const data = await parseResponse(response);

      const activeCategories = data.categories || [];

      setCategories(activeCategories);

      if (activeCategories.length > 0) {
        selectCategory(activeCategories[0].name);
      }
    } catch (error: any) {
      Alert.alert(
        'Error',
        error.message || 'Unable to load categories.'
      );
    } finally {
      setLoadingCategories(false);
    }
  };

  // FETCH PRODUCTS FOR SELECTED CATEGORY
  const selectCategory = async (categoryName: string) => {
    try {
      setSelectedCategory(categoryName);
      setLoadingProducts(true);
      setProducts([]);

      const response = await fetch(
        `${API_URL}/api/products/category/${encodeURIComponent(categoryName)}`
      );

      const data = await parseResponse(response);

      setProducts(data.products || []);
    } catch (error: any) {
      Alert.alert(
        'Error',
        error.message || 'Unable to load products.'
      );
    } finally {
      setLoadingProducts(false);
    }
  };

  // OPEN PRODUCT DETAILS
  const openProduct = (productId: string) => {
    router.push({
      pathname: '/product/[id]',
      params: { id: productId },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={theme.name === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backButton}>←</Text>
        </TouchableOpacity>

        <View>
          <Text style={styles.logo}>FASHIONKART</Text>
          <Text style={styles.subtitle}>EXPLORE CATEGORIES</Text>
        </View>

        <View style={{ width: 30 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.heading}>Shop by Category</Text>

        <Text style={styles.description}>
          Discover styles made for you.
        </Text>

        {/* CATEGORY LIST */}
        {loadingCategories ? (
          <ActivityIndicator
            size="large"
            color={colors.primary}
            style={styles.loader}
          />
        ) : categories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
          >
            {categories.map((category) => (
              <TouchableOpacity
                key={category._id}
                style={[
                  styles.categoryCard,
                  selectedCategory === category.name &&
                    styles.activeCategory,
                ]}
                onPress={() => selectCategory(category.name)}
              >
                {category.image ? (
                  <Image
                    source={{ uri: category.image }}
                    style={styles.categoryImage}
                  />
                ) : (
                  <View style={styles.categoryPlaceholder}>
                    <Text style={styles.categoryPlaceholderText}>
                      {category.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <Text
                  style={[
                    styles.categoryName,
                    selectedCategory === category.name &&
                      styles.activeCategoryName,
                  ]}
                >
                  {category.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.emptyText}>
            No categories available.
          </Text>
        )}

        {/* SELECTED CATEGORY */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {selectedCategory || 'Products'}
          </Text>

          <Text style={styles.productCount}>
            {products.length} products
          </Text>
        </View>

        {/* PRODUCTS */}
        {loadingProducts ? (
          <ActivityIndicator
            size="large"
            color={colors.primary}
            style={styles.loader}
          />
        ) : products.length > 0 ? (
          <View style={styles.productGrid}>
            {products.map((product) => (
              <TouchableOpacity
                key={product._id}
                style={styles.productCard}
                activeOpacity={0.8}
                onPress={() => openProduct(product._id)}
              >
                <Image
                  source={{ uri: product.image }}
                  style={styles.productImage}
                />

                <View style={styles.productInfo}>
                  <Text style={styles.brand}>
                    {product.brand}
                  </Text>

                  <Text style={styles.productName} numberOfLines={2}>
                    {product.name}
                  </Text>

                  <View style={styles.ratingRow}>
                    {product.totalReviews > 0 ? (
                      <>
                        <Text style={styles.star}>★</Text>

                        <Text style={styles.rating}>
                          {Number(product.averageRating).toFixed(1)}
                        </Text>

                        <Text style={styles.reviewCount}>
                          ({product.totalReviews})
                        </Text>
                      </>
                    ) : (
                      <Text style={styles.noRating}>
                        No reviews yet
                      </Text>
                    )}
                  </View>

                  <Text style={styles.price}>
                    ₹{Number(product.price).toLocaleString('en-IN')}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          !loadingCategories && (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🛍️</Text>

              <Text style={styles.emptyTitle}>
                No Products Found
              </Text>

              <Text style={styles.emptyText}>
                There are currently no products in this category.
              </Text>
            </View>
          )
        )}
      </ScrollView>

      {/* BOTTOM NAVIGATION */}
      <View style={styles.bottomNavigation}>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.replace('/')}
        >
          <Text style={styles.navIcon}>⌂</Text>
          <Text style={styles.navText}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem}>
          <Text style={styles.activeNavIcon}>▦</Text>
          <Text style={styles.activeNavText}>Categories</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/wishlist')}
        >
          <Text style={styles.navIcon}>♥</Text>
          <Text style={styles.navText}>Wishlist</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/account')}
        >
          <Text style={styles.navIcon}>♙</Text>
          <Text style={styles.navText}>Profile</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.card,
    },
    backButton: {
      fontSize: 28,
      color: colors.primary,
    },
    logo: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.primary,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: 9,
      color: colors.secondaryText,
      letterSpacing: 2,
      textAlign: 'center',
      marginTop: 3,
    },
    heading: {
      fontSize: 23,
      fontWeight: '900',
      color: colors.text,
      marginHorizontal: 18,
      marginTop: 25,
    },
    description: {
      fontSize: 13,
      color: colors.secondaryText,
      marginHorizontal: 18,
      marginTop: 6,
    },
    categoryScroll: {
      marginTop: 22,
      paddingLeft: 15,
    },
    categoryCard: {
      width: 110,
      alignItems: 'center',
      marginRight: 12,
      padding: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    activeCategory: {
      borderColor: colors.primary,
      backgroundColor: colors.backgroundElement,
    },
    categoryImage: {
      width: 85,
      height: 85,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
    },
    categoryPlaceholder: {
      width: 85,
      height: 85,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
      alignItems: 'center',
      justifyContent: 'center',
    },
    categoryPlaceholderText: {
      fontSize: 35,
      fontWeight: '900',
      color: colors.primary,
    },
    categoryName: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.text,
      marginTop: 9,
      marginBottom: 5,
    },
    activeCategoryName: {
      color: colors.primary,
    },
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginHorizontal: 18,
      marginTop: 30,
      marginBottom: 18,
    },
    sectionTitle: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.text,
    },
    productCount: {
      fontSize: 11,
      color: colors.secondaryText,
    },
    productGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
    },
    productCard: {
      width: '48%',
      marginBottom: 20,
      backgroundColor: colors.card,
      borderRadius: 8,
      overflow: 'hidden',
    },
    productImage: {
      width: '100%',
      height: 185,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
    },
    productInfo: {
      padding: 8,
    },
    brand: {
      fontSize: 13,
      fontWeight: '900',
      color: colors.text,
    },
    productName: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 4,
    },
    ratingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
    },
    star: {
      color: '#F5A623',
      fontSize: 14,
    },
    rating: {
      fontSize: 11,
      fontWeight: '800',
      marginLeft: 4,
      color: colors.text,
    },
    reviewCount: {
      fontSize: 10,
      color: colors.secondaryText,
      marginLeft: 4,
    },
    noRating: {
      fontSize: 10,
      color: colors.secondaryText,
    },
    price: {
      fontSize: 14,
      fontWeight: '900',
      color: colors.text,
      marginTop: 8,
    },
    loader: {
      marginTop: 40,
    },
    emptyContainer: {
      alignItems: 'center',
      paddingVertical: 55,
      paddingHorizontal: 25,
    },
    emptyIcon: {
      fontSize: 45,
    },
    emptyTitle: {
      fontSize: 19,
      fontWeight: '900',
      marginTop: 12,
      color: colors.text,
    },
    emptyText: {
      fontSize: 13,
      color: colors.secondaryText,
      textAlign: 'center',
      marginTop: 10,
    },
    bottomNavigation: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
      height: 62,
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    navItem: {
      alignItems: 'center',
      justifyContent: 'center',
      flex: 1,
    },
    navIcon: {
      fontSize: 23,
      color: colors.secondaryText,
    },
    activeNavIcon: {
      fontSize: 24,
      color: colors.primary,
    },
    navText: {
      fontSize: 10,
      color: colors.secondaryText,
      marginTop: 3,
    },
    activeNavText: {
      fontSize: 10,
      color: colors.primary,
      fontWeight: '800',
      marginTop: 3,
    },
  });
}