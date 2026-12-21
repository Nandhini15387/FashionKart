import { useFocusEffect, useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useState,
} from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

import { useCart } from '@/context/CartContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useWishlist } from '@/context/WishlistContext';
import { API_URL, getToken } from '@/services/api';
import {
  connectActivitySocket,
  disconnectActivitySocket,
} from '@/services/socket';

import { SafeAreaView } from 'react-native-safe-area-context';

const priceFilters = [
  { label: 'All Prices', value: 0 },
  { label: 'Under ₹1,000', value: 1000 },
  { label: 'Under ₹1,500', value: 1500 },
  { label: 'Under ₹2,000', value: 2000 },
];

const discountFilters = [
  { label: 'All Discounts', value: 0 },
  { label: '30% Off+', value: 30 },
  { label: '50% Off+', value: 50 },
];

const sortOptions = [
  { label: 'Recommended', value: 'default' },
  { label: 'Price: Low to High', value: 'low' },
  { label: 'Price: High to Low', value: 'high' },
  { label: 'Name: A to Z', value: 'name' },
];

type Product = {
  id: string;
  name: string;
  brand: string;
  price: string;
  oldPrice: string;
  priceValue: number;
  oldPriceValue: number;
  category: string;
  image: string;
  averageRating: number;
  totalReviews: number;
  sizes?: string[];
};

export default function HomeScreen() {
  const router = useRouter();
  const [gridWidth, setGridWidth] = useState(0);

  const isDesktop = Platform.OS === 'web' && gridWidth >= 1100;
  const isTablet = gridWidth >= 700 && !isDesktop;

  const columns = isDesktop ? 4 : isTablet ? 3 : 2;

  const cardWidth =
    gridWidth > 0
      ? (gridWidth - 28 - (columns - 1) * 12) / columns
      : 0;

  const { theme } = useAppTheme();
  const colors = theme.colors;

  const styles = createStyles(colors);

  const { cartCount, addToCart } = useCart();

  const {
    wishlistCount,
    addToWishlist,
    removeFromWishlist,
    isWishlisted,
  } = useWishlist();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>(['All']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [recentlyViewed, setRecentlyViewed] = useState<any[]>([]);
  const [recentlyViewedLoading, setRecentlyViewedLoading] = useState(false);

  const [continueShopping, setContinueShopping] = useState<any[]>([]);
  const [continueShoppingLoading, setContinueShoppingLoading] = useState(false);

  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [personalizedRecommendations, setPersonalizedRecommendations] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [selectedSize, setSelectedSize] = useState('');

  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedPrice, setSelectedPrice] = useState(0);
  const [selectedDiscount, setSelectedDiscount] = useState(0);
  const [sortBy, setSortBy] = useState('default');

  // CROSS-PLATFORM MESSAGE
  const showMessage = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // FETCH PRODUCTS FROM MONGODB
  const fetchProducts = async () => {
    try {
      setLoading(true);
      setError('');

      const response = await fetch(`${API_URL}/api/products`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load products.');
      }

      const formattedProducts: Product[] = (data.products || []).map(
        (item: any) => ({
          id: item._id,
          name: item.name,
          brand: item.brand,
          price: `₹${Number(item.price).toLocaleString('en-IN')}`,
          oldPrice: `₹${Number(item.oldPrice || 0).toLocaleString('en-IN')}`,
          priceValue: Number(item.price),
          oldPriceValue: Number(item.oldPrice || 0),
          category: item.category,
          image: item.image,
          averageRating: Number(item.averageRating || 0),
          totalReviews: Number(item.totalReviews || 0),
          sizes: item.sizes || ['S', 'M', 'L', 'XL'],
        })
      );

      setProducts(formattedProducts);
    } catch (err: any) {
      console.log('Product loading error:', err);
      setError(err.message || 'Unable to connect to server.');
    } finally {
      setLoading(false);
    }
  };

  // FETCH CATEGORIES FROM MONGODB
  const fetchCategories = async () => {
    try {
      const response = await fetch(`${API_URL}/api/categories`);
      const data = await response.json();

      console.log('Categories received:', data);

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load categories.');
      }

      const categoryNames = (data.categories || []).map(
        (item: any) => item.name
      );

      setCategories(['All', ...categoryNames]);
    } catch (error) {
      console.log('Category loading error:', error);
    }
  };

  // FETCH RECENTLY VIEWED PRODUCTS
  const fetchRecentlyViewed = async () => {
    try {
      setRecentlyViewedLoading(true);

      const token = await getToken();

      if (token) {
        const response = await fetch(
          `${API_URL}/api/recently-viewed`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (response.ok && data.success) {
          setRecentlyViewed(data.products || []);
          return;
        }

        console.log('Server Recently Viewed error:', data.message);
      }

      const storedHistory = await AsyncStorage.getItem(
        'fashionkart_recently_viewed'
      );

      const history = storedHistory
        ? JSON.parse(storedHistory)
        : [];

      const guestProducts = Array.isArray(history)
        ? history
            .filter((item: any) => item.product)
            .map((item: any) => ({
              ...item.product,
              viewedAt: item.viewedAt,
            }))
        : [];

      setRecentlyViewed(guestProducts);
    } catch (error) {
      console.log('Recently Viewed loading error:', error);
    } finally {
      setRecentlyViewedLoading(false);
    }
  };

  // FETCH CONTINUE SHOPPING PRODUCTS
  const fetchContinueShopping = async () => {
    try {
      setContinueShoppingLoading(true);

      const token = await getToken();

      if (token) {
        const response = await fetch(
          `${API_URL}/api/recently-viewed/continue-shopping`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (response.ok && data.success) {
          setContinueShopping(data.products || []);
          return;
        }

        console.log('Continue Shopping API error:', data.message);
      }

      const storedHistory = await AsyncStorage.getItem(
        'fashionkart_recently_viewed'
      );

      const history = storedHistory
        ? JSON.parse(storedHistory)
        : [];

      const guestProducts = Array.isArray(history)
        ? history
            .filter((item: any) => item.product)
            .map((item: any) => ({
              ...item.product,
              viewedAt: item.viewedAt,
            }))
        : [];

      setContinueShopping(guestProducts);
    } catch (error) {
      console.log('Continue Shopping loading error:', error);
    } finally {
      setContinueShoppingLoading(false);
    }
  };

  // FETCH PERSONALIZED OR POPULAR RECOMMENDATIONS
  const fetchRecommendations = async () => {
    try {
      setRecommendationsLoading(true);

      const token = await getToken();

      const headers: Record<string, string> = {};

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(`${API_URL}/api/recommendations`, {
        method: 'GET',
        headers,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to load recommendations.'
        );
      }

      setRecommendations(data.recommendations || []);
      setPersonalizedRecommendations(Boolean(data.personalized));
    } catch (error) {
      console.log('Recommendation loading error:', error);
      setRecommendations([]);
      setPersonalizedRecommendations(false);
    } finally {
      setRecommendationsLoading(false);
    }
  };

  // INITIAL DATA LOADING
  useEffect(() => {
    fetchProducts();
    fetchCategories();
  }, []);

  // REFRESH ACTIVITY AND CONNECT REAL-TIME SOCKET
  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      let socket: Awaited<
        ReturnType<typeof connectActivitySocket>
      > = null;

      fetchRecentlyViewed();
      fetchContinueShopping();
      fetchRecommendations();

      const setupSocket = async () => {
        try {
          const connectedSocket = await connectActivitySocket();

          if (!isActive || !connectedSocket) {
            return;
          }

          socket = connectedSocket;

          socket.on('recentlyViewedUpdated', (data: any) => {
            console.log(
              'Real-time Recently Viewed update received.'
            );

            if (data.success) {
              setRecentlyViewed(data.products || []);
            }

            fetchContinueShopping();
            fetchRecommendations();
          });

          socket.on('browsingHistoryUpdated', () => {
            console.log(
              'Real-time Browsing History update received.'
            );

            fetchRecommendations();
          });
        } catch (error) {
          console.log('Socket setup error:', error);
        }
      };

      setupSocket();

      return () => {
        isActive = false;

        if (socket) {
          socket.off('recentlyViewedUpdated');
          socket.off('browsingHistoryUpdated');
        }

        disconnectActivitySocket();
      };
    }, [])
  );

  const openProduct = (productId: string) => {
    router.push({
      pathname: '/product/[id]',
      params: { id: productId },
    });
  };

  // ADD OR REMOVE WISHLIST
  const toggleWishlist = async (product: Product) => {
    try {
      if (isWishlisted(product.id)) {
        await removeFromWishlist(product.id);
        showMessage('Wishlist', 'Product removed from wishlist.');
      } else {
        await addToWishlist({
          id: product.id,
          name: product.name,
          brand: product.brand,
          price: product.price,
          oldPrice: product.oldPrice,
          image: product.image,
        });

        showMessage('Wishlist', 'Product added successfully!');
      }
    } catch (error: any) {
      console.log('Wishlist update error:', error);
      showMessage(
        'Wishlist',
        error?.message || 'Unable to update your wishlist.'
      );
    }
  };

  // ADD OR REMOVE CONTINUE SHOPPING OR RECOMMENDED PRODUCT
  const addContinueProductToWishlist = async (product: any) => {
    const productId = product._id || product.id;

    if (!productId) return;

    try {
      if (isWishlisted(productId)) {
        await removeFromWishlist(productId);
        showMessage('Wishlist', 'Product removed from wishlist.');
      } else {
        await addToWishlist({
          id: productId,
          name: product.name,
          brand: product.brand,
          price: `₹${Number(product.price).toLocaleString('en-IN')}`,
          oldPrice: `₹${Number(product.oldPrice || 0).toLocaleString('en-IN')}`,
          image: product.image,
        });

        showMessage('Wishlist', 'Product added successfully!');
      }
    } catch (error: any) {
      console.log('Wishlist update error:', error);
      showMessage(
        'Wishlist',
        error?.message || 'Unable to update your wishlist.'
      );
    }
  };

  // OPEN SIZE SELECTION
  const openSizeSelection = (product: any) => {
    const sizes =
      Array.isArray(product.sizes) && product.sizes.length > 0
        ? product.sizes
        : ['S', 'M', 'L', 'XL'];

    setSelectedProduct({
      ...product,
      sizes,
    });

    setSelectedSize('');
  };

  // ADD SELECTED PRODUCT TO CART
  const confirmAddToCart = () => {
    if (!selectedProduct || !selectedSize) {
      showMessage('Select Size', 'Please select a size first.');
      return;
    }

    const productId = selectedProduct._id || selectedProduct.id;

    addToCart({
      id: productId,
      name: selectedProduct.name,
      brand: selectedProduct.brand,
      price: Number(selectedProduct.price),
      image: selectedProduct.image,
      size: selectedSize,
    });

    setSelectedProduct(null);
    setSelectedSize('');

    showMessage('Cart', 'Product added to your cart successfully!');
  };

  // FILTER PRODUCTS
  const filteredProducts = products.filter((product) => {
    const matchesSearch =
      product.name.toLowerCase().includes(searchText.toLowerCase()) ||
      product.brand.toLowerCase().includes(searchText.toLowerCase());

    const matchesCategory =
      selectedCategory === 'All' ||
      product.category.toLowerCase() === selectedCategory.toLowerCase();

    const discount =
      product.oldPriceValue > 0
        ? ((product.oldPriceValue - product.priceValue) /
            product.oldPriceValue) *
          100
        : 0;

    const matchesPrice =
      selectedPrice === 0 ||
      product.priceValue < selectedPrice;

    const matchesDiscount =
      selectedDiscount === 0 ||
      discount >= selectedDiscount;

    return (
      matchesSearch &&
      matchesCategory &&
      matchesPrice &&
      matchesDiscount
    );
  });

  // SORT PRODUCTS
  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortBy === 'low') {
      return a.priceValue - b.priceValue;
    }

    if (sortBy === 'high') {
      return b.priceValue - a.priceValue;
    }

    if (sortBy === 'name') {
      return a.name.localeCompare(b.name);
    }

    return 0;
  });

  const resetFilters = () => {
    setSearchText('');
    setSelectedCategory('All');
    setSelectedPrice(0);
    setSelectedDiscount(0);
    setSortBy('default');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={theme.name === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={styles.logo}>FASHIONKART</Text>
            <Text style={styles.tagline}>STYLE THAT DEFINES YOU</Text>
          </View>

          <View style={styles.headerIcons}>
            <TouchableOpacity
              onPress={() => router.push('/wishlist')}
            >
              <View>
                <Text style={styles.icon}>♡</Text>

                {wishlistCount > 0 && (
                  <View style={styles.cartBadge}>
                    <Text style={styles.cartBadgeText}>
                      {wishlistCount}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => router.push('/cart')}>
              <View>
                <Text style={styles.icon}>🛍</Text>

                {cartCount > 0 && (
                  <View style={styles.cartBadge}>
                    <Text style={styles.cartBadgeText}>
                      {cartCount}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* SEARCH */}
        <View style={styles.searchContainer}>
          <Text style={styles.searchIcon}>⌕</Text>

          <TextInput
            placeholder="Search products or brands"
            placeholderTextColor={colors.secondaryText}
            style={styles.searchInput}
            value={searchText}
            onChangeText={setSearchText}
            autoCapitalize="none"
            returnKeyType="search"
          />

          {searchText.length > 0 && (
            <TouchableOpacity onPress={() => setSearchText('')}>
              <Text style={styles.clearSearch}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* CATEGORIES */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoryContainer}
        >
          {categories.map((category) => (
            <TouchableOpacity
              key={category}
              style={[
                styles.categoryButton,
                selectedCategory === category &&
                  styles.activeCategoryButton,
              ]}
              onPress={() => setSelectedCategory(category)}
            >
              <Text
                style={[
                  styles.categoryText,
                  selectedCategory === category &&
                    styles.activeCategoryText,
                ]}
              >
                {category}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

                {/* BANNER */}
        <View style={styles.banner}>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1000',
            }}
            style={styles.bannerImage}
          />

          <View style={styles.bannerOverlay}>
            <Text style={styles.bannerSmall}>
              THE BIG FASHION SALE
            </Text>

            <Text style={styles.bannerTitle}>
              UP TO 60% OFF
            </Text>

            <Text style={styles.bannerSubtitle}>
              Discover your new style
            </Text>

            <TouchableOpacity
              style={styles.shopButton}
              onPress={() => router.push('/discounts')}
            >
              <Text style={styles.shopButtonText}>
                SHOP NOW →
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* RECENTLY VIEWED */}
        {(recentlyViewed.length > 0 || recentlyViewedLoading) && (
          <View style={styles.recentSection}>
            <View style={styles.recentHeader}>
              <View>
                <Text style={styles.sectionTitle}>
                  RECENTLY VIEWED
                </Text>

                <Text style={styles.sectionSubtitle}>
                  Pick up where you left off
                </Text>
              </View>
            </View>

            {recentlyViewedLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.recentList}
              >
                {recentlyViewed.map((product: any, index: number) => {
                  const productId = product._id || product.id;

                  if (!productId) return null;

                  return (
                    <TouchableOpacity
                      key={`${productId}-${index}`}
                      style={styles.recentCard}
                      onPress={() => openProduct(productId)}
                    >
                      <Image
                        source={{ uri: product.image }}
                        style={styles.recentImage}
                      />

                      <Text
                        style={styles.recentBrand}
                        numberOfLines={1}
                      >
                        {product.brand}
                      </Text>

                      <Text
                        style={styles.recentName}
                        numberOfLines={1}
                      >
                        {product.name}
                      </Text>

                      <Text style={styles.recentPrice}>
                        ₹{Number(product.price || 0).toLocaleString('en-IN')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* CONTINUE SHOPPING */}
        {(continueShopping.length > 0 || continueShoppingLoading) && (
          <View style={styles.continueSection}>
            <View style={styles.recentHeader}>
              <View>
                <Text style={styles.sectionTitle}>
                  CONTINUE SHOPPING
                </Text>

                <Text style={styles.sectionSubtitle}>
                  Products waiting for you
                </Text>
              </View>
            </View>

            {continueShoppingLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.recentList}
              >
                {continueShopping.map((product: any, index: number) => {
                  const productId = product._id || product.id;

                  if (!productId) return null;

                  const liked = isWishlisted(productId);

                  return (
                    <View
                      key={`continue-${productId}-${index}`}
                      style={styles.continueCard}
                    >
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => openProduct(productId)}
                      >
                        <Image
                          source={{ uri: product.image }}
                          style={styles.continueImage}
                        />

                        <Text
                          style={styles.recentBrand}
                          numberOfLines={1}
                        >
                          {product.brand}
                        </Text>

                        <Text
                          style={styles.recentName}
                          numberOfLines={1}
                        >
                          {product.name}
                        </Text>

                        <Text style={styles.recentPrice}>
                          ₹{Number(product.price || 0).toLocaleString('en-IN')}
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.continueActions}>
                        <TouchableOpacity
                          style={styles.addCartButton}
                          onPress={() => openSizeSelection(product)}
                        >
                          <Text style={styles.addCartButtonText}>
                            ADD TO CART
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.addWishlistButton}
                          onPress={() =>
                            addContinueProductToWishlist(product)
                          }
                        >
                          <Text
                            style={[
                              styles.addWishlistButtonText,
                              liked && styles.likedIcon,
                            ]}
                          >
                            {liked ? '♥' : '♡'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* YOU MAY ALSO LIKE */}
        {(recommendations.length > 0 || recommendationsLoading) && (
          <View style={styles.continueSection}>
            <View style={styles.recentHeader}>
              <View>
                <Text style={styles.sectionTitle}>
                  YOU MAY ALSO LIKE
                </Text>

                <Text style={styles.sectionSubtitle}>
                  {personalizedRecommendations
                    ? 'Picked based on your shopping activity'
                    : 'Popular picks for you'}
                </Text>
              </View>
            </View>

            {recommendationsLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.recentList}
              >
                {recommendations.map((product: any, index: number) => {
                  const productId = product._id || product.id;

                  if (!productId) return null;

                  const liked = isWishlisted(productId);

                  return (
                    <View
                      key={`recommendation-${productId}-${index}`}
                      style={styles.continueCard}
                    >
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => openProduct(productId)}
                      >
                        <Image
                          source={{ uri: product.image }}
                          style={styles.continueImage}
                        />

                        <Text
                          style={styles.recentBrand}
                          numberOfLines={1}
                        >
                          {product.brand}
                        </Text>

                        <Text
                          style={styles.recentName}
                          numberOfLines={1}
                        >
                          {product.name}
                        </Text>

                        <Text style={styles.recentPrice}>
                          ₹{Number(product.price || 0).toLocaleString('en-IN')}
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.continueActions}>
                        <TouchableOpacity
                          style={styles.addCartButton}
                          onPress={() => openSizeSelection(product)}
                        >
                          <Text style={styles.addCartButtonText}>
                            ADD TO CART
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.addWishlistButton}
                          onPress={() =>
                            addContinueProductToWishlist(product)
                          }
                        >
                          <Text
                            style={[
                              styles.addWishlistButtonText,
                              liked && styles.likedIcon,
                            ]}
                          >
                            {liked ? '♥' : '♡'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* FILTER SECTION */}
        <View style={styles.filterSection}>
          <Text style={styles.filterHeading}>FILTER BY PRICE</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {priceFilters.map((filter) => (
              <TouchableOpacity
                key={filter.label}
                style={[
                  styles.filterChip,
                  selectedPrice === filter.value &&
                    styles.activeFilterChip,
                ]}
                onPress={() => setSelectedPrice(filter.value)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selectedPrice === filter.value &&
                      styles.activeFilterChipText,
                  ]}
                >
                  {filter.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.filterHeading}>FILTER BY DISCOUNT</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {discountFilters.map((filter) => (
              <TouchableOpacity
                key={filter.label}
                style={[
                  styles.filterChip,
                  selectedDiscount === filter.value &&
                    styles.activeFilterChip,
                ]}
                onPress={() => setSelectedDiscount(filter.value)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selectedDiscount === filter.value &&
                      styles.activeFilterChipText,
                  ]}
                >
                  {filter.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.filterHeading}>SORT PRODUCTS</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {sortOptions.map((option) => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.filterChip,
                  sortBy === option.value &&
                    styles.activeFilterChip,
                ]}
                onPress={() => setSortBy(option.value)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    sortBy === option.value &&
                      styles.activeFilterChipText,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* PRODUCT HEADER */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              {searchText ||
              selectedCategory !== 'All' ||
              selectedPrice !== 0 ||
              selectedDiscount !== 0
                ? 'FILTERED PRODUCTS'
                : 'TRENDING NOW'}
            </Text>

            <Text style={styles.sectionSubtitle}>
              {sortedProducts.length} products found
            </Text>
          </View>

          <TouchableOpacity onPress={resetFilters}>
            <Text style={styles.viewAll}>RESET ALL</Text>
          </TouchableOpacity>
        </View>

        {/* LOADING */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>
              Loading FashionKart products...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.noResults}>
            <Text style={styles.noResultsTitle}>
              Unable to Load Products
            </Text>

            <Text style={styles.noResultsText}>{error}</Text>

            <TouchableOpacity
              style={styles.resetButton}
              onPress={fetchProducts}
            >
              <Text style={styles.resetButtonText}>
                TRY AGAIN
              </Text>
            </TouchableOpacity>
          </View>
        ) : sortedProducts.length > 0 ? (
          <View
            style={styles.productGrid}
            onLayout={(event) => {
              const width = event.nativeEvent.layout.width;

              setGridWidth((previousWidth) =>
                Math.abs(previousWidth - width) > 1
                  ? width
                  : previousWidth
              );
           }}
          >
            {sortedProducts.map((product) => {
              const discount =
                product.oldPriceValue > 0
                  ? Math.round(
                      ((product.oldPriceValue - product.priceValue) /
                        product.oldPriceValue) *
                        100
                    )
                  : 0;

              const liked = isWishlisted(product.id);

              return (
                <TouchableOpacity
                  key={product.id}
                  style={[styles.productCard, { width: cardWidth }]}
                  activeOpacity={0.8}
                  onPress={() => openProduct(product.id)}
                >
                  <Image
                    source={{ uri: product.image }}
                    style={styles.productImage}
                  />

                  {discount > 0 && (
                    <View style={styles.discountBadge}>
                      <Text style={styles.discountBadgeText}>
                        {discount}% OFF
                      </Text>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.wishlistButton}
                    activeOpacity={0.7}
                    onPress={(event) => {
                      event.stopPropagation();
                      toggleWishlist(product);
                    }}
                  >
                    <Text
                      style={[
                        styles.wishlistIcon,
                        liked && styles.likedIcon,
                      ]}
                    >
                      {liked ? '♥' : '♡'}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.productInfo}>
                    <Text style={styles.brandName}>
                      {product.brand}
                    </Text>

                    <Text style={styles.productName}>
                      {product.name}
                    </Text>

                    <View style={styles.ratingContainer}>
                      {product.totalReviews > 0 ? (
                        <>
                          <Text style={styles.ratingStar}>★</Text>

                          <Text style={styles.ratingText}>
                            {product.averageRating.toFixed(1)}
                          </Text>

                          <Text style={styles.reviewCount}>
                            ({product.totalReviews}{' '}
                            {product.totalReviews === 1 ? 'review' : 'reviews'})
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.noRatingText}>
                          No reviews yet
                        </Text>
                      )}
                    </View>

                    <View style={styles.priceContainer}>
                      <Text style={styles.price}>
                        {product.price}
                      </Text>

                      <Text style={styles.oldPrice}>
                        {product.oldPrice}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.noResults}>
            <Text style={styles.noResultsIcon}>🔍</Text>

            <Text style={styles.noResultsTitle}>
              No Products Found
            </Text>

            <Text style={styles.noResultsText}>
              Try changing your search, price range or discount filter.
            </Text>

            <TouchableOpacity
              style={styles.resetButton}
              onPress={resetFilters}
            >
              <Text style={styles.resetButtonText}>
                RESET ALL FILTERS
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* FOOTER */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>FASHIONKART</Text>

          <Text style={styles.footerSubtext}>
            Fashion is what you buy. Style is what you do with it.
          </Text>
        </View>
      </ScrollView>

      {/* SIZE SELECTION MODAL */}
      <Modal
        visible={selectedProduct !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedProduct(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sizeModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>SELECT SIZE</Text>

              <TouchableOpacity
                onPress={() => {
                  setSelectedProduct(null);
                  setSelectedSize('');
                }}
              >
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedProduct && (
              <>
                <Text style={styles.modalProductName}>
                  {selectedProduct.name}
                </Text>

                <Text style={styles.modalProductPrice}>
                  ₹{Number(selectedProduct.price).toLocaleString('en-IN')}
                </Text>

                <Text style={styles.sizeLabel}>
                  Choose your size
                </Text>

                <View style={styles.sizeOptions}>
                  {selectedProduct.sizes.map((size: string) => (
                    <TouchableOpacity
                      key={size}
                      style={[
                        styles.sizeOption,
                        selectedSize === size && styles.selectedSizeOption,
                      ]}
                      onPress={() => setSelectedSize(size)}
                    >
                      <Text
                        style={[
                          styles.sizeOptionText,
                          selectedSize === size &&
                            styles.selectedSizeOptionText,
                        ]}
                      >
                        {size}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={styles.confirmCartButton}
                  onPress={confirmAddToCart}
                >
                  <Text style={styles.confirmCartButtonText}>
                    ADD TO CART
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* BOTTOM NAVIGATION */}
      <View style={styles.bottomNavigation}>
        <TouchableOpacity style={styles.navItem}>
          <Text style={styles.activeNavIcon}>⌂</Text>
          <Text style={styles.activeNavText}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => router.push('/categories')}
        >
          <Text style={styles.navIcon}>▦</Text>
          <Text style={styles.navText}>Categories</Text>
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
      backgroundColor: colors.card,
    },

    logo: {
      fontSize: 23,
      fontWeight: '900',
      color: colors.primary,
      letterSpacing: 1,
    },

    tagline: {
      fontSize: 9,
      letterSpacing: 2,
      color: colors.secondaryText,
      marginTop: 3,
    },

    headerIcons: {
      flexDirection: 'row',
      gap: 20,
    },

    icon: {
      fontSize: 27,
      color: colors.text,
    },

    cartBadge: {
      position: 'absolute',
      top: -7,
      right: -9,
      backgroundColor: colors.primary,
      width: 19,
      height: 19,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
    },

    cartBadgeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '900',
    },

    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.backgroundElement,
      marginHorizontal: 16,
      marginTop: 12,
      borderRadius: 8,
      paddingHorizontal: 12,
      height: 45,
    },

    searchIcon: {
      fontSize: 25,
      color: colors.secondaryText,
      marginRight: 10,
    },

    searchInput: {
      flex: 1,
      fontSize: 13,
      color: colors.text,
    },

    clearSearch: {
      fontSize: 17,
      color: colors.secondaryText,
      paddingHorizontal: 8,
    },

    categoryContainer: {
      marginTop: 18,
      marginBottom: 18,
      paddingLeft: 12,
    },

    categoryButton: {
      backgroundColor: colors.backgroundElement,
      paddingHorizontal: 23,
      paddingVertical: 11,
      borderRadius: 20,
      marginHorizontal: 5,
    },

    activeCategoryButton: {
      backgroundColor: colors.primary,
    },

    categoryText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '700',
    },

    activeCategoryText: {
      color: '#FFFFFF',
    },

    banner: {
      height: 230,
      marginHorizontal: 16,
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: colors.backgroundElement,
    },

    bannerImage: {
      width: '100%',
      height: '100%',
      position: 'absolute',
    },

    bannerOverlay: {
      flex: 1,
      justifyContent: 'center',
      padding: 20,
      backgroundColor: 'rgba(0,0,0,0.48)',
    },

    bannerSmall: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 2,
    },

    bannerTitle: {
      color: '#FFFFFF',
      fontSize: 30,
      fontWeight: '900',
      marginTop: 8,
    },

    bannerSubtitle: {
      color: '#FFFFFF',
      fontSize: 14,
      marginTop: 5,
    },

    shopButton: {
      backgroundColor: '#FFFFFF',
      alignSelf: 'flex-start',
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 5,
      marginTop: 17,
    },

    shopButtonText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '900',
    },

    recentSection: {
      marginTop: 25,
      marginBottom: 10,
    },

    recentHeader: {
      paddingHorizontal: 18,
      marginBottom: 15,
    },

    recentList: {
      paddingHorizontal: 14,
    },

    recentCard: {
      width: 135,
      marginRight: 12,
    },

    recentImage: {
      width: 135,
      height: 155,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
    },

    recentBrand: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.text,
      marginTop: 8,
    },

    recentName: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 4,
    },

    recentPrice: {
      fontSize: 12,
      fontWeight: '900',
      color: colors.primary,
      marginTop: 5,
    },

    continueSection: {
      marginTop: 25,
      marginBottom: 10,
    },

    continueCard: {
      width: 155,
      marginRight: 12,
      backgroundColor: colors.card,
    },

    continueImage: {
      width: 155,
      height: 155,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
    },

    continueActions: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 10,
      gap: 7,
    },

    addCartButton: {
      flex: 1,
      backgroundColor: colors.primary,
      paddingVertical: 10,
      borderRadius: 5,
      alignItems: 'center',
    },

    addCartButtonText: {
      color: '#FFFFFF',
      fontSize: 9,
      fontWeight: '900',
    },

    addWishlistButton: {
      width: 35,
      height: 35,
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: 5,
      alignItems: 'center',
      justifyContent: 'center',
    },

    addWishlistButtonText: {
      fontSize: 22,
      color: colors.primary,
    },

    filterSection: {
      marginTop: 25,
      paddingHorizontal: 16,
    },

    filterHeading: {
      fontSize: 13,
      fontWeight: '900',
      color: colors.text,
      marginTop: 16,
      marginBottom: 10,
      letterSpacing: 0.5,
    },

    filterChip: {
      backgroundColor: colors.backgroundElement,
      paddingHorizontal: 15,
      paddingVertical: 10,
      borderRadius: 20,
      marginRight: 9,
      marginBottom: 5,
    },

    activeFilterChip: {
      backgroundColor: colors.primary,
    },

    filterChipText: {
      fontSize: 11,
      color: colors.secondaryText,
      fontWeight: '700',
    },

    activeFilterChipText: {
      color: '#FFFFFF',
    },

    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 18,
      marginTop: 28,
      marginBottom: 17,
    },

    sectionTitle: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.text,
      letterSpacing: 1,
    },

    sectionSubtitle: {
      color: colors.secondaryText,
      fontSize: 12,
      marginTop: 4,
    },

    viewAll: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '800',
    },

    productGrid: {
      width: '100%',
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-start',
      gap: 12,
      paddingHorizontal: 14,
    },

      productCard: {
      marginBottom: 10,
      backgroundColor: colors.card,
      overflow: 'hidden',
    },

    productImage: {
      width: '100%',
      aspectRatio: 0.78,
      borderRadius: 7,
      backgroundColor: colors.backgroundElement,
      resizeMode: 'cover',
    },

    discountBadge: {
      position: 'absolute',
      top: 9,
      left: 8,
      backgroundColor: colors.primary,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 4,
    },

    discountBadgeText: {
      color: '#FFFFFF',
      fontSize: 9,
      fontWeight: '900',
    },

    wishlistButton: {
      position: 'absolute',
      top: 9,
      right: 9,
      backgroundColor: colors.card,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },

    wishlistIcon: {
      fontSize: 21,
      color: colors.text,
    },

    likedIcon: {
      color: colors.primary,
    },

    productInfo: {
      padding: 8,
    },

    brandName: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.text,
    },

    productName: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 4,
    },

    ratingContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
    },

    ratingStar: {
      color: '#F5A623',
      fontSize: 14,
      marginRight: 4,
    },

    ratingText: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.text,
    },

    reviewCount: {
      fontSize: 10,
      color: colors.secondaryText,
      marginLeft: 4,
    },

    noRatingText: {
      fontSize: 10,
      color: colors.secondaryText,
    },

    priceContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 7,
    },

    price: {
      fontSize: 13,
      fontWeight: '900',
      color: colors.text,
    },

    oldPrice: {
      fontSize: 10,
      color: colors.secondaryText,
      textDecorationLine: 'line-through',
    },

    noResults: {
      alignItems: 'center',
      paddingHorizontal: 25,
      paddingVertical: 55,
    },

    noResultsIcon: {
      fontSize: 50,
    },

    noResultsTitle: {
      fontSize: 20,
      fontWeight: '900',
      color: colors.text,
      marginTop: 15,
    },

    noResultsText: {
      color: colors.secondaryText,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 10,
      lineHeight: 21,
    },

    resetButton: {
      backgroundColor: colors.primary,
      paddingHorizontal: 22,
      paddingVertical: 13,
      borderRadius: 6,
      marginTop: 20,
    },

    resetButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 12,
    },

    loadingContainer: {
      alignItems: 'center',
      paddingVertical: 55,
    },

    loadingText: {
      color: colors.secondaryText,
      fontSize: 13,
      marginTop: 12,
    },

    footer: {
      alignItems: 'center',
      paddingVertical: 30,
      backgroundColor: colors.backgroundElement,
      marginTop: 10,
    },

    footerText: {
      fontSize: 20,
      fontWeight: '900',
      color: colors.primary,
      letterSpacing: 2,
    },

    footerSubtext: {
      fontSize: 10,
      color: colors.secondaryText,
      marginTop: 8,
    },

    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },

    sizeModal: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 22,
      paddingBottom: 35,
    },

    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    modalTitle: {
      fontSize: 18,
      fontWeight: '900',
      color: colors.text,
    },

    modalClose: {
      fontSize: 22,
      color: colors.secondaryText,
    },

    modalProductName: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginTop: 18,
    },

    modalProductPrice: {
      fontSize: 16,
      fontWeight: '900',
      color: colors.primary,
      marginTop: 6,
    },

    sizeLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.secondaryText,
      marginTop: 22,
      marginBottom: 12,
    },

    sizeOptions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
    },

    sizeOption: {
      width: 52,
      height: 45,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },

    selectedSizeOption: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },

    sizeOptionText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },

    selectedSizeOptionText: {
      color: '#FFFFFF',
    },

    confirmCartButton: {
      backgroundColor: colors.primary,
      paddingVertical: 15,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 25,
    },

    confirmCartButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '900',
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