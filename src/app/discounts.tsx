import { useEffect, useState } from 'react';

import {
    ActivityIndicator,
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

type Product = {
  id: string;
  name: string;
  brand: string;
  price: number;
  oldPrice: number;
  image: string;
  discount: number;
};

export default function DiscountsScreen() {
  const router = useRouter();

  const { theme } = useAppTheme();
  const colors = theme.colors;

  const styles = createStyles(colors);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDiscountProducts();
  }, []);

  const fetchDiscountProducts = async () => {
    try {
      setLoading(true);
      setError('');

      const response = await fetch(`${API_URL}/api/products`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || 'Unable to load discount products.'
        );
      }

      const discountedProducts: Product[] = (
        data.products || []
      )
        .map((item: any) => {
          const price = Number(item.price || 0);
          const oldPrice = Number(item.oldPrice || 0);

          const discount =
            oldPrice > price && oldPrice > 0
              ? Math.round(
                  ((oldPrice - price) / oldPrice) * 100
                )
              : 0;

          return {
            id: item._id,
            name: item.name,
            brand: item.brand,
            price,
            oldPrice,
            image: item.image,
            discount,
          };
        })
        .filter((item: Product) => item.discount >= 30)
        .sort(
          (a: Product, b: Product) =>
            b.discount - a.discount
        );

      setProducts(discountedProducts);
    } catch (err: any) {
      console.log('Discount products error:', err);

      setError(
        err.message || 'Unable to connect to the server.'
      );
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (price: number) =>
    `₹${price.toLocaleString('en-IN')}`;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={
          theme.name === 'dark'
            ? 'light-content'
            : 'dark-content'
        }
        backgroundColor={colors.background}
      />

      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>

        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>
            FASHIONKART
          </Text>

          <Text style={styles.headerSubtitle}>
            SPECIAL OFFERS
          </Text>
        </View>

        <View style={{ width: 35 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
      >
        {/* SALE BANNER */}
        <View style={styles.saleBanner}>
          <Text style={styles.saleSmall}>
            EXCLUSIVE FASHION DEALS
          </Text>

          <Text style={styles.saleTitle}>
            BIG SALE
          </Text>

          <Text style={styles.saleDiscount}>
            UP TO 60% OFF
          </Text>

          <Text style={styles.saleDescription}>
            Discover your favourite styles at amazing prices.
          </Text>
        </View>

        {/* SECTION HEADER */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              DISCOUNTED PRODUCTS
            </Text>

            <Text style={styles.sectionSubtitle}>
              {products.length} amazing deals available
            </Text>
          </View>
        </View>

        {/* LOADING */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator
              size="large"
              color={colors.primary}
            />

            <Text style={styles.loadingText}>
              Finding the best deals for you...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>
              Unable to Load Offers
            </Text>

            <Text style={styles.emptyText}>
              {error}
            </Text>

            <TouchableOpacity
              style={styles.retryButton}
              onPress={fetchDiscountProducts}
            >
              <Text style={styles.retryButtonText}>
                TRY AGAIN
              </Text>
            </TouchableOpacity>
          </View>
        ) : products.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🏷️</Text>

            <Text style={styles.emptyTitle}>
              No Discount Offers Yet
            </Text>

            <Text style={styles.emptyText}>
              Check back later for exciting fashion deals!
            </Text>
          </View>
        ) : (
          <View style={styles.productGrid}>
            {products.map((product) => (
              <TouchableOpacity
                key={product.id}
                style={styles.productCard}
                activeOpacity={0.85}
                onPress={() =>
                  router.push({
                    pathname: '/product/[id]',
                    params: {
                      id: product.id,
                    },
                  })
                }
              >
                <View>
                  <Image
                    source={{ uri: product.image }}
                    style={styles.productImage}
                  />

                  <View style={styles.discountBadge}>
                    <Text style={styles.discountText}>
                      {product.discount}% OFF
                    </Text>
                  </View>
                </View>

                <View style={styles.productInfo}>
                  <Text
                    style={styles.brand}
                    numberOfLines={1}
                  >
                    {product.brand}
                  </Text>

                  <Text
                    style={styles.productName}
                    numberOfLines={2}
                  >
                    {product.name}
                  </Text>

                  <View style={styles.priceRow}>
                    <Text style={styles.price}>
                      {formatPrice(product.price)}
                    </Text>

                    <Text style={styles.oldPrice}>
                      {formatPrice(product.oldPrice)}
                    </Text>
                  </View>

                  <Text style={styles.savings}>
                    You save{' '}
                    {formatPrice(
                      product.oldPrice - product.price
                    )}
                  </Text>

                  <View style={styles.shopButton}>
                    <Text style={styles.shopButtonText}>
                      VIEW PRODUCT →
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* FOOTER */}
        <View style={styles.footer}>
          <Text style={styles.footerTitle}>
            FASHIONKART
          </Text>

          <Text style={styles.footerText}>
            Great style. Amazing prices.
          </Text>
        </View>
      </ScrollView>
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
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
      backgroundColor: colors.card,
    },

    backButton: {
      width: 35,
      height: 35,
      justifyContent: 'center',
    },

    backText: {
      fontSize: 28,
      color: colors.text,
    },

    headerTitleContainer: {
      alignItems: 'center',
    },

    headerTitle: {
      fontSize: 19,
      fontWeight: '900',
      color: colors.primary,
      letterSpacing: 1,
    },

    headerSubtitle: {
      fontSize: 9,
      color: colors.secondaryText,
      letterSpacing: 2,
      marginTop: 3,
    },

    saleBanner: {
      margin: 16,
      padding: 25,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: 'center',
    },

    saleSmall: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 2,
    },

    saleTitle: {
      color: '#FFFFFF',
      fontSize: 35,
      fontWeight: '900',
      marginTop: 8,
    },

    saleDiscount: {
      color: '#FFFFFF',
      fontSize: 25,
      fontWeight: '900',
      marginTop: 5,
    },

    saleDescription: {
      color: '#FFFFFF',
      fontSize: 12,
      textAlign: 'center',
      marginTop: 12,
    },

    sectionHeader: {
      paddingHorizontal: 18,
      marginTop: 15,
      marginBottom: 18,
    },

    sectionTitle: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.text,
      letterSpacing: 0.5,
    },

    sectionSubtitle: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 5,
    },

    productGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
    },

    productCard: {
      width: '48%',
      marginBottom: 18,
      backgroundColor: colors.card,
      borderRadius: 9,
      overflow: 'hidden',
    },

    productImage: {
      width: '100%',
      aspectRatio: 0.78,
      backgroundColor: colors.backgroundElement,
    },

    discountBadge: {
      position: 'absolute',
      top: 9,
      left: 8,
      backgroundColor: colors.primary,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 4,
    },

    discountText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '900',
    },

    productInfo: {
      padding: 10,
    },

    brand: {
      fontSize: 13,
      fontWeight: '900',
      color: colors.text,
    },

    productName: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 5,
      minHeight: 30,
    },

    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 7,
      marginTop: 9,
    },

    price: {
      fontSize: 14,
      fontWeight: '900',
      color: colors.primary,
    },

    oldPrice: {
      fontSize: 10,
      color: colors.secondaryText,
      textDecorationLine: 'line-through',
    },

    savings: {
      fontSize: 10,
      color: '#168A50',
      fontWeight: '800',
      marginTop: 6,
    },

    shopButton: {
      backgroundColor: colors.primary,
      paddingVertical: 10,
      alignItems: 'center',
      borderRadius: 5,
      marginTop: 12,
    },

    shopButtonText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '900',
    },

    loadingContainer: {
      alignItems: 'center',
      paddingVertical: 60,
    },

    loadingText: {
      color: colors.secondaryText,
      fontSize: 13,
      marginTop: 12,
    },

    emptyContainer: {
      alignItems: 'center',
      paddingHorizontal: 25,
      paddingVertical: 60,
    },

    emptyIcon: {
      fontSize: 45,
    },

    emptyTitle: {
      color: colors.text,
      fontSize: 19,
      fontWeight: '900',
      marginTop: 15,
    },

    emptyText: {
      color: colors.secondaryText,
      fontSize: 13,
      textAlign: 'center',
      marginTop: 10,
      lineHeight: 21,
    },

    retryButton: {
      backgroundColor: colors.primary,
      paddingHorizontal: 25,
      paddingVertical: 12,
      borderRadius: 6,
      marginTop: 20,
    },

    retryButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 12,
    },

    footer: {
      alignItems: 'center',
      paddingVertical: 30,
      marginTop: 15,
      backgroundColor: colors.backgroundElement,
    },

    footerTitle: {
      color: colors.primary,
      fontSize: 20,
      fontWeight: '900',
      letterSpacing: 2,
    },

    footerText: {
      color: colors.secondaryText,
      fontSize: 11,
      marginTop: 7,
    },
  });
}