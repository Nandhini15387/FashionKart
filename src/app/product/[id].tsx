import { useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { useCart } from '@/context/CartContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useWishlist } from '@/context/WishlistContext';
import { API_URL, getToken } from '@/services/api';

interface ColorImage {
  color: string;
  image: string;
}

interface Product {
  id: string;
  name: string;
  brand: string;
  price: number;
  oldPrice: number;
  image: string;
  colorImages: ColorImage[];
  category: string;
  description: string;
  sizes: string[];
  colors: string[];
  stock: number;
  rating: number;
  discount: number;
}

export default function ProductDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();

  console.log('PRODUCT SCREEN ID:', id);

  const router = useRouter();

  // SAFELY RETURN TO THE PREVIOUS SCREEN.
  // If no previous screen exists, navigate to Home.
  const goBackSafely = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const { theme } = useAppTheme();
  const colors = theme.colors;
  const styles = createStyles(colors);

  const { addToCart } = useCart();

  const {
    addToWishlist,
    removeFromWishlist,
    isWishlisted,
  } = useWishlist();

  const [product, setProduct] = useState<Product | null>(null);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [loading, setLoading] = useState(true);
  const [addingToBag, setAddingToBag] = useState(false);
  const [error, setError] = useState('');

  // TRACK RECENTLY VIEWED AND BROWSING HISTORY
  const trackProductView = async (product: Product) => {
    try {
      const viewedAt = new Date().toISOString();

      const recentlyViewedKey = 'fashionkart_recently_viewed';

      const existingRecentlyViewed =
        await AsyncStorage.getItem(recentlyViewedKey);

      const recentlyViewed = existingRecentlyViewed
        ? JSON.parse(existingRecentlyViewed)
        : [];

      const updatedRecentlyViewed = recentlyViewed.filter(
        (item: any) => item.productId !== product.id
      );

      updatedRecentlyViewed.unshift({
        productId: product.id,
        viewedAt,
        product,
      });

      await AsyncStorage.setItem(
        recentlyViewedKey,
        JSON.stringify(updatedRecentlyViewed.slice(0, 20))
      );

      const browsingHistoryKey = 'fashionkart_browsing_history';

      const existingBrowsingHistory =
        await AsyncStorage.getItem(browsingHistoryKey);

      const browsingHistory = existingBrowsingHistory
        ? JSON.parse(existingBrowsingHistory)
        : [];

      const updatedBrowsingHistory = browsingHistory.filter(
        (item: any) => item.productId !== product.id
      );

      updatedBrowsingHistory.unshift({
        productId: product.id,
        viewedAt,
        product,
      });

      await AsyncStorage.setItem(
        browsingHistoryKey,
        JSON.stringify(updatedBrowsingHistory.slice(0, 50))
      );

      const token = await getToken();

      if (token) {
        const recentlyViewedResponse = await fetch(
          `${API_URL}/api/recently-viewed/${product.id}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          }
        );

        if (!recentlyViewedResponse.ok) {
          console.log(
            'Recently Viewed API Error:',
            await recentlyViewedResponse.text()
          );
        }

        const browsingHistoryResponse = await fetch(
          `${API_URL}/api/browsing-history/${product.id}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          }
        );

        if (!browsingHistoryResponse.ok) {
          console.log(
            'Browsing History API Error:',
            await browsingHistoryResponse.text()
          );
        } else {
          console.log('Browsing history synchronized successfully.');
        }
      }

      console.log('Product view tracked:', product.name);
    } catch (error) {
      console.log('Product Tracking Error:', error);
    }
  };

  useEffect(() => {
    if (id) {
      fetchProduct();
    }
  }, [id]);

  const fetchProduct = async () => {
    try {
      setLoading(true);
      setError('');

      const response = await fetch(
        `${API_URL}/api/products/${id}`
      );

      const responseText = await response.text();

      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          `Server returned an invalid response. Check API endpoint. Response: ${responseText.slice(0, 150)}`
        );
      }

      console.log('PRODUCT API RESPONSE:', JSON.stringify(data));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load product.');
      }

      const item = data.product || data;

      const formattedProduct: Product = {
        id: item._id || item.id,
        name: item.name,
        brand: item.brand,
        price: Number(item.price),
        oldPrice: Number(item.oldPrice || 0),
        image: item.image,
        colorImages: item.colorImages || [],
        category: item.category || '',
        description:
          item.description ||
          'Discover the latest fashion with FashionKart. Enjoy stylish designs, comfortable materials and great prices.',
        sizes: item.sizes || ['S', 'M', 'L', 'XL'],
        colors: item.colors || [],
        stock: Number(item.stock || 0),
        rating: Number(item.rating || 0),
        discount: Number(item.discount || 0),
      };

      setProduct(formattedProduct);
      setSelectedSize('');
      setSelectedColor('');

      await trackProductView(formattedProduct);
    } catch (err: any) {
      console.log('Product Fetch Error:', err.message);
      setError(err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  // GET IMAGE FOR SELECTED COLOR
  const selectedProductImage = product
    ? (product.colorImages || []).find(
        (item) =>
          item.color.trim().toLowerCase() ===
          selectedColor.trim().toLowerCase()
      )?.image || product.image
    : '';

  const wishlisted = product ? isWishlisted(product.id) : false;

  const handleWishlist = () => {
    if (!product) return;

    if (wishlisted) {
      removeFromWishlist(product.id);

      Alert.alert(
        'Wishlist',
        'Product removed from your wishlist.'
      );
    } else {
      addToWishlist({
        id: product.id,
        name: product.name,
        brand: product.brand,
        price: `₹${product.price.toLocaleString('en-IN')}`,
        oldPrice: `₹${product.oldPrice.toLocaleString('en-IN')}`,
        image: selectedProductImage,
      });

      Alert.alert(
        'Wishlist',
        'Product added to your wishlist!'
      );
    }
  };

  // SHOW VALIDATION MESSAGES ON WEB AND NATIVE
  const showSelectionMessage = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
      return;
    }

    Alert.alert(title, message);
  };

  // VALIDATE PRODUCT SELECTION BEFORE ADD TO BAG OR BUY NOW
  const validateProductSelection = () => {
    if (!product) return false;

    if (!selectedSize) {
      showSelectionMessage(
        'Select Size',
        'Please select your preferred size before continuing.'
      );
      return false;
    }

    if (product.colors.length > 0 && !selectedColor) {
      showSelectionMessage(
        'Select Color',
        'Please select your preferred colour before continuing.'
      );
      return false;
    }

    if (product.stock <= 0) {
      showSelectionMessage(
        'Out of Stock',
        'This product is currently unavailable.'
      );
      return false;
    }

    return true;
  };

  // ADD PRODUCT TO BAG
  const handleAddToBag = async () => {
    if (!product || addingToBag) return;

    if (!validateProductSelection()) return;

    try {
      setAddingToBag(true);

      await addToCart({
        id: product.id,
        name: product.name,
        brand: product.brand,
        price: product.price,
        image: selectedProductImage,
        size: selectedSize,
        color: selectedColor,
      });

      // SHOW SUCCESS MESSAGE AFTER THE PRODUCT IS ADDED.
      if (Platform.OS === 'web') {
        window.alert(
          `Product Added Successfully!\n\n${product.name} has been added to your shopping bag.`
        );
      } else {
        Alert.alert(
          'Product Added Successfully!',
          `${product.name} has been added to your shopping bag.`,
          [
            {
              text: 'CONTINUE SHOPPING',
              style: 'cancel',
            },
            {
              text: 'VIEW BAG',
              onPress: () => router.push('/cart'),
            },
          ]
        );
      }
    } catch (error: any) {
      console.log('Add To Bag Error:', error);

      const errorMessage =
        error?.message ||
        'Something went wrong while adding this product to your bag. Please try again.';

      if (Platform.OS === 'web') {
        window.alert(
          `Unable to Add Product\n\n${errorMessage}`
        );
      } else {
        Alert.alert(
          'Unable to Add Product',
          errorMessage
        );
      }
    } finally {
      setAddingToBag(false);
    }
  };

  // BUY ONLY THE CURRENT PRODUCT
  const handleBuyNow = () => {
    if (!product) return;

    if (!validateProductSelection()) return;

    router.push({
      pathname: '/checkout',
      params: {
        mode: 'direct',
        productId: product.id,
        size: selectedSize,
        color: selectedColor,
      },
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar
          barStyle={theme.name === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />

        <ActivityIndicator size="large" color={colors.primary} />

        <Text style={styles.statusText}>Loading product...</Text>
      </View>
    );
  }

  if (error || !product) {
    return (
      <View style={styles.center}>
        <StatusBar
          barStyle={theme.name === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={colors.background}
        />

        <Text style={styles.errorText}>
          {error || 'Product not found!'}
        </Text>

        <TouchableOpacity onPress={fetchProduct}>
          <Text style={styles.backText}>Try Again</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={goBackSafely}>
          <Text style={styles.backText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <StatusBar
        barStyle={theme.name === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />

      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={goBackSafely}
        >
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>

        <Image
          key={selectedProductImage}
          source={{ uri: selectedProductImage }}
          style={styles.image}
        />

        <View style={styles.details}>
          <Text style={styles.brand}>{product.brand}</Text>

          <Text style={styles.name}>{product.name}</Text>

          <View style={styles.priceRow}>
            <Text style={styles.price}>
              ₹{product.price.toLocaleString('en-IN')}
            </Text>

            {product.oldPrice > 0 && (
              <Text style={styles.oldPrice}>
                ₹{product.oldPrice.toLocaleString('en-IN')}
              </Text>
            )}
          </View>

          {product.discount > 0 && (
            <Text style={styles.discount}>
              {product.discount}% OFF
            </Text>
          )}

          {product.rating > 0 && (
            <Text style={styles.rating}>
              ⭐ {product.rating} Rating
            </Text>
          )}

          {/* COLOR SELECTION */}
          {product.colors.length > 0 && (
            <>
              <Text style={styles.heading}>Select Color</Text>

              <View style={styles.colors}>
                {product.colors.map((color) => (
                  <TouchableOpacity
                    key={color}
                    style={[
                      styles.colorButton,
                      selectedColor === color &&
                        styles.selectedColor,
                    ]}
                    onPress={() => setSelectedColor(color)}
                  >
                    <View
                      style={[
                        styles.colorDot,
                        {
                          backgroundColor:
                            color.toLowerCase() === 'cream'
                              ? '#fffdd0'
                              : color.toLowerCase() === 'beige'
                                ? '#f5f5dc'
                                : color.toLowerCase() === 'gold'
                                  ? '#d4af37'
                                  : color.toLowerCase(),
                        },
                      ]}
                    />

                    <Text
                      style={[
                        styles.colorText,
                        selectedColor === color &&
                          styles.selectedColorText,
                      ]}
                    >
                      {color}
                    </Text>

                    {selectedColor === color && (
                      <Text style={styles.checkMark}>✓</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* SIZE SELECTION */}
          <Text style={styles.heading}>Select Size</Text>

          <View style={styles.sizes}>
            {product.sizes.map((size) => (
              <TouchableOpacity
                key={size}
                style={[
                  styles.sizeButton,
                  selectedSize === size && styles.selectedSize,
                ]}
                onPress={() => setSelectedSize(size)}
              >
                <Text
                  style={[
                    styles.sizeText,
                    selectedSize === size && styles.selectedSizeText,
                  ]}
                >
                  {size}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text
            style={[
              styles.stockText,
              product.stock <= 0 && styles.outOfStockText,
            ]}
          >
            {product.stock > 0
              ? 'In Stock'
              : 'Currently Out of Stock'}
          </Text>

          {/* ADD TO BAG */}
          <TouchableOpacity
            style={[
              styles.addButton,
              product.stock <= 0 && styles.disabledButton,
            ]}
            onPress={handleAddToBag}
            disabled={product.stock <= 0 || addingToBag}
          >
            {addingToBag ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.addButtonText}>
                {product.stock > 0 ? 'ADD TO BAG' : 'OUT OF STOCK'}
              </Text>
            )}
          </TouchableOpacity>

          {/* BUY NOW */}
          <TouchableOpacity
            style={[
              styles.buyNowButton,
              product.stock <= 0 && styles.disabledButton,
            ]}
            onPress={handleBuyNow}
            disabled={product.stock <= 0 || addingToBag}
          >
            <Text style={styles.buyNowText}>
              BUY NOW
            </Text>
          </TouchableOpacity>

          {/* VIEW SHOPPING BAG */}
          <TouchableOpacity
            style={styles.viewBagButton}
            onPress={() => router.push('/cart')}
          >
            <Text style={styles.viewBagText}>
              VIEW SHOPPING BAG
            </Text>
          </TouchableOpacity>

          {/* WISHLIST */}
          <TouchableOpacity
            style={[
              styles.wishlistButton,
              wishlisted && styles.activeWishlistButton,
            ]}
            onPress={handleWishlist}
          >
            <Text
              style={[
                styles.wishlistText,
                wishlisted && styles.activeWishlistText,
              ]}
            >
              {wishlisted
                ? '❤️ ADDED TO WISHLIST'
                : '♡ ADD TO WISHLIST'}
            </Text>
          </TouchableOpacity>

          {/* REVIEWS */}
          <TouchableOpacity
            style={styles.reviewButton}
            onPress={() => router.push(`/reviews/${product.id}`)}
          >
            <Text style={styles.reviewButtonText}>
              ⭐ WRITE A REVIEW
            </Text>
          </TouchableOpacity>

          <Text style={styles.heading}>Product Details</Text>

          <Text style={styles.description}>
            {product.description}
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

function createStyles(colors: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    center: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
      backgroundColor: colors.background,
    },

    statusText: {
      marginTop: 12,
      color: colors.secondaryText,
      fontSize: 15,
    },

    errorText: {
      fontSize: 16,
      color: colors.text,
      marginBottom: 15,
      textAlign: 'center',
    },

    backButton: {
      padding: 16,
    },

    backText: {
      fontSize: 17,
      color: colors.primary,
      fontWeight: 'bold',
      marginTop: 10,
    },

    image: {
      width: '100%',
      height: 400,
      resizeMode: 'cover',
      backgroundColor: colors.backgroundElement,
    },

    details: {
      padding: 20,
    },

    brand: {
      fontSize: 20,
      fontWeight: 'bold',
      color: colors.text,
    },

    name: {
      fontSize: 17,
      color: colors.secondaryText,
      marginTop: 5,
    },

    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 15,
    },

    price: {
      fontSize: 22,
      fontWeight: 'bold',
      color: colors.text,
    },

    oldPrice: {
      fontSize: 16,
      color: colors.secondaryText,
      textDecorationLine: 'line-through',
      marginLeft: 12,
    },

    discount: {
      color: colors.primary,
      fontWeight: 'bold',
      marginTop: 5,
    },

    rating: {
      color: colors.text,
      marginTop: 8,
    },

    heading: {
      fontSize: 18,
      fontWeight: 'bold',
      marginTop: 25,
      marginBottom: 15,
      color: colors.text,
    },

    colors: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },

    colorButton: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 13,
      borderRadius: 25,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      gap: 7,
    },

    selectedColor: {
      borderColor: colors.primary,
      backgroundColor: colors.backgroundElement,
    },

    colorDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },

    colorText: {
      fontSize: 14,
      color: colors.text,
    },

    selectedColorText: {
      color: colors.primary,
      fontWeight: 'bold',
    },

    checkMark: {
      color: colors.primary,
      fontWeight: 'bold',
    },

    sizes: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },

    sizeButton: {
      minWidth: 48,
      height: 48,
      paddingHorizontal: 10,
      borderRadius: 25,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      justifyContent: 'center',
      alignItems: 'center',
    },

    selectedSize: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },

    sizeText: {
      fontSize: 15,
      color: colors.text,
    },

    selectedSizeText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
    },

    stockText: {
      color: '#16833c',
      marginTop: 15,
      fontWeight: '600',
    },

    outOfStockText: {
      color: '#E53935',
    },

    addButton: {
      backgroundColor: colors.primary,
      padding: 17,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 20,
    },

    disabledButton: {
      backgroundColor: colors.secondaryText,
    },

    addButtonText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
      fontSize: 16,
    },

    buyNowButton: {
      backgroundColor: '#16833c',
      padding: 17,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    buyNowText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
      fontSize: 16,
    },

    viewBagButton: {
      backgroundColor: colors.text,
      padding: 17,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    viewBagText: {
      color: colors.background,
      fontWeight: 'bold',
      fontSize: 14,
    },

    wishlistButton: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      padding: 17,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    activeWishlistButton: {
      borderColor: colors.primary,
      backgroundColor: colors.backgroundElement,
    },

    wishlistText: {
      fontWeight: 'bold',
      fontSize: 14,
      color: colors.text,
    },

    activeWishlistText: {
      color: colors.primary,
    },

    reviewButton: {
      backgroundColor: colors.text,
      padding: 17,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    reviewButtonText: {
      color: colors.background,
      fontWeight: '900',
      fontSize: 14,
    },

    description: {
      color: colors.secondaryText,
      fontSize: 15,
      lineHeight: 24,
    },
  });
}
