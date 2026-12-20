import { useRouter } from 'expo-router';
import React from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import { useCart } from '@/context/CartContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useWishlist } from '@/context/WishlistContext';
import { API_URL } from '@/services/api';

export default function WishlistScreen() {
  const router = useRouter();

  const { theme } = useAppTheme();
  const colors = theme.colors;
  const styles = createStyles(colors);

  const {
    wishlist,
    removeFromWishlist,
    refreshWishlist,
  } = useWishlist();

  const { addToCart } = useCart();

  const [loading, setLoading] = React.useState(true);
  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [addingId, setAddingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const loadWishlist = async () => {
      try {
        await refreshWishlist();
      } finally {
        setLoading(false);
      }
    };

    loadWishlist();
  }, []);

  const showMessage = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleAddToBag = async (
    product: (typeof wishlist)[number]
  ) => {
    if (addingId === product.id) return;

    try {
      setAddingId(product.id);

      const response = await fetch(
        `${API_URL}/api/products/${product.id}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load product details.');
      }

      const item = data.product || data;

      const availableSizes: string[] = Array.isArray(item.sizes)
        ? item.sizes.filter(
            (size: unknown) =>
              typeof size === 'string' && size.trim().length > 0
          )
        : [];

      if (availableSizes.length === 0) {
        throw new Error('No available sizes found for this product.');
      }

      const availableColors: string[] = Array.isArray(item.colors)
        ? item.colors
        : [];

      const selectedSize = availableSizes[0];
      const selectedColor = availableColors[0] || '';

      const price = Number(item.price);

      if (!Number.isFinite(price) || price <= 0) {
        throw new Error('This product has invalid price details.');
      }

      if (Number(item.stock) <= 0) {
        throw new Error('This product is currently out of stock.');
      }

      await addToCart({
        id: product.id,
        name: product.name,
        brand: product.brand,
        price,
        image: product.image,
        size: selectedSize,
        color: selectedColor,
      });

      showMessage(
        'Added to Bag',
        `${product.name} added successfully.\nSize: ${selectedSize}${selectedColor ? `\nColor: ${selectedColor}` : ''}`
      );
    } catch (error) {
      console.log('Add to bag error:', error);

      showMessage(
        'Unable to Add Product',
        error instanceof Error
          ? error.message
          : 'Unable to add this product to your bag.'
      );
    } finally {
      setAddingId(null);
    }
  };

  const handleRemove = async (id: string) => {
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm(
            'Are you sure you want to remove this product from your wishlist?'
          )
        : true;

    if (!confirmed) return;

    if (Platform.OS !== 'web') {
      Alert.alert(
        'Remove Product',
        'Are you sure you want to remove this product from your wishlist?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => performRemove(id),
          },
        ]
      );
      return;
    }

    await performRemove(id);
  };

  const performRemove = async (id: string) => {
    try {
      setRemovingId(id);
      await removeFromWishlist(id);
      await refreshWishlist();
    } catch (error) {
      console.log('Remove wishlist error:', error);
      showMessage(
        'Error',
        'Unable to remove this product. Please try again.'
      );
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>

        <Text style={styles.title}>MY WISHLIST</Text>

        <View style={{ width: 50 }} />
      </View>

      <Text style={styles.count}>
        {wishlist.length} saved products
      </Text>

      {loading ? (
        <View style={styles.empty}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.emptyText}>Loading wishlist...</Text>
        </View>
      ) : wishlist.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>♡</Text>

          <Text style={styles.emptyTitle}>
            Your Wishlist is Empty
          </Text>

          <Text style={styles.emptyText}>
            Save your favourite products here and find them whenever you need.
          </Text>

          <TouchableOpacity
            style={styles.shopButton}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.shopButtonText}>
              EXPLORE PRODUCTS
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          {wishlist.map((product) => (
            <View key={product.id} style={styles.card}>
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/product/[id]',
                    params: { id: product.id },
                  })
                }
              >
                <Image
                  source={{ uri: product.image }}
                  style={styles.image}
                />
              </TouchableOpacity>

              <View style={styles.info}>
                <Text style={styles.brand}>{product.brand}</Text>
                <Text style={styles.name}>{product.name}</Text>
                <Text style={styles.price}>{product.price}</Text>

                <TouchableOpacity
                  style={[
                    styles.addButton,
                    addingId === product.id && styles.disabledButton,
                  ]}
                  disabled={addingId === product.id}
                  onPress={() => handleAddToBag(product)}
                >
                  <Text style={styles.addButtonText}>
                    {addingId === product.id
                      ? 'ADDING...'
                      : 'ADD TO BAG'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={removingId === product.id}
                  onPress={() => handleRemove(product.id)}
                >
                  <Text style={styles.remove}>
                    {removingId === product.id
                      ? 'REMOVING...'
                      : 'REMOVE ♡'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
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
      padding: 18,
      backgroundColor: colors.card,
    },
    back: {
      color: colors.primary,
      fontWeight: 'bold',
    },
    title: {
      fontSize: 18,
      fontWeight: '900',
      color: colors.text,
    },
    count: {
      color: colors.secondaryText,
      paddingHorizontal: 18,
      marginBottom: 15,
      marginTop: 5,
    },
    empty: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 30,
    },
    emptyIcon: {
      fontSize: 75,
      color: colors.primary,
    },
    emptyTitle: {
      fontSize: 21,
      fontWeight: '900',
      color: colors.text,
      marginTop: 15,
    },
    emptyText: {
      textAlign: 'center',
      color: colors.secondaryText,
      marginTop: 10,
      lineHeight: 22,
    },
    shopButton: {
      backgroundColor: colors.primary,
      padding: 15,
      borderRadius: 6,
      marginTop: 25,
    },
    shopButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
    },
    card: {
      flexDirection: 'row',
      marginHorizontal: 16,
      marginBottom: 18,
      padding: 10,
      backgroundColor: colors.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    image: {
      width: 115,
      height: 145,
      borderRadius: 7,
      backgroundColor: colors.backgroundElement,
    },
    info: {
      flex: 1,
      paddingLeft: 13,
      justifyContent: 'center',
    },
    brand: {
      fontSize: 15,
      fontWeight: '900',
      color: colors.text,
    },
    name: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 5,
    },
    price: {
      fontSize: 15,
      fontWeight: '900',
      color: colors.text,
      marginTop: 8,
    },
    addButton: {
      backgroundColor: colors.primary,
      padding: 10,
      alignItems: 'center',
      borderRadius: 5,
      marginTop: 12,
    },
    disabledButton: {
      opacity: 0.6,
    },
    addButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 11,
    },
    remove: {
      color: colors.primary,
      fontWeight: 'bold',
      fontSize: 11,
      marginTop: 10,
    },
  });
}