import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCart } from '@/context/CartContext';
import { useAppTheme } from '@/context/ThemeContext';

export default function CartScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();

  const colors = theme.colors;
  const styles = createStyles(colors);

  const {
    cart,
    savedForLater,
    removeFromCart,
    updateQuantity,
    saveForLater,
    moveToCart,
    removeSavedItem,
  } = useCart();

  const goBackSafely = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const total = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBackSafely}>
          <Text style={styles.backButton}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>MY BAG</Text>

        <View style={{ width: 30 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {cart.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🛍️</Text>

            <Text style={styles.emptyTitle}>
              Your bag is empty!
            </Text>

            <Text style={styles.emptyText}>
              Looks like you haven't added anything yet.
            </Text>

            <TouchableOpacity
              style={styles.shopButton}
              onPress={() => router.push('/')}
            >
              <Text style={styles.shopButtonText}>
                START SHOPPING
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>
              Shopping Bag ({cart.length} items)
            </Text>

            {cart.map((item, index) => (
              <View
                key={`${item.id}-${item.size}-${item.color || 'no-color'}-${index}`}
                style={styles.cartItem}
              >
                <Image
                  source={{ uri: item.image }}
                  style={styles.productImage}
                />

                <View style={styles.productDetails}>
                  <Text style={styles.brand}>
                    {item.brand}
                  </Text>

                  <Text style={styles.productName}>
                    {item.name}
                  </Text>

                  <Text style={styles.variant}>
                    Size: {item.size}
                  </Text>

                  {!!item.color && (
                    <Text style={styles.variant}>
                      Color: {item.color}
                    </Text>
                  )}

                  <Text style={styles.price}>
                    ₹{item.price.toLocaleString('en-IN')}
                  </Text>

                  <View style={styles.quantityContainer}>
                    <TouchableOpacity
                      style={styles.quantityButton}
                      onPress={() =>
                        updateQuantity(
                          item.id,
                          item.size,
                          item.quantity - 1,
                          item.color
                        )
                      }
                    >
                      <Text style={styles.quantityText}>−</Text>
                    </TouchableOpacity>

                    <Text style={styles.quantity}>
                      {item.quantity}
                    </Text>

                    <TouchableOpacity
                      style={styles.quantityButton}
                      onPress={() =>
                        updateQuantity(
                          item.id,
                          item.size,
                          item.quantity + 1,
                          item.color
                        )
                      }
                    >
                      <Text style={styles.quantityText}>+</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      onPress={() =>
                        saveForLater(
                          item.id,
                          item.size,
                          item.color
                        )
                      }
                    >
                      <Text style={styles.saveButton}>
                        SAVE FOR LATER
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() =>
                        removeFromCart(
                          item.id,
                          item.size,
                          item.color
                        )
                      }
                    >
                      <Text style={styles.removeButton}>
                        REMOVE
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}

            <View style={styles.billContainer}>
              <Text style={styles.billTitle}>
                PRICE DETAILS
              </Text>

              <View style={styles.billRow}>
                <Text style={styles.billText}>
                  Total Amount
                </Text>

                <Text style={styles.billText}>
                  ₹{total.toLocaleString('en-IN')}
                </Text>
              </View>

              <View style={styles.billRow}>
                <Text style={styles.billText}>
                  Delivery
                </Text>

                <Text style={styles.freeDelivery}>
                  FREE
                </Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.billRow}>
                <Text style={styles.totalText}>
                  Total
                </Text>

                <Text style={styles.totalText}>
                  ₹{total.toLocaleString('en-IN')}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.checkoutButton}
              onPress={() => router.push('/checkout')}
            >
              <Text style={styles.checkoutText}>
                PLACE ORDER →
              </Text>
            </TouchableOpacity>
          </>
        )}

        {/* SAVED FOR LATER - ALWAYS VISIBLE */}
        <View style={styles.savedSection}>
          <Text style={styles.sectionTitle}>
            SAVED FOR LATER ({savedForLater.length})
          </Text>

          {savedForLater.length === 0 ? (
            <View style={styles.savedEmptyContainer}>
              <Text style={styles.savedEmptyText}>
                No saved items yet.
              </Text>

              <Text style={styles.savedHint}>
                Products you save for later will appear here.
              </Text>
            </View>
          ) : (
            savedForLater.map((item, index) => (
              <View
                key={`${item.id}-${item.size}-${item.color || 'no-color'}-${index}`}
                style={styles.cartItem}
              >
                <Image
                  source={{ uri: item.image }}
                  style={styles.productImage}
                />

                <View style={styles.productDetails}>
                  <Text style={styles.brand}>
                    {item.brand}
                  </Text>

                  <Text style={styles.productName}>
                    {item.name}
                  </Text>

                  <Text style={styles.variant}>
                    Size: {item.size}
                  </Text>

                  {!!item.color && (
                    <Text style={styles.variant}>
                      Color: {item.color}
                    </Text>
                  )}

                  <Text style={styles.price}>
                    ₹{item.price.toLocaleString('en-IN')}
                  </Text>

                  <TouchableOpacity
                    style={styles.moveButton}
                    onPress={() =>
                      moveToCart(
                        item.id,
                        item.size,
                        item.color
                      )
                    }
                  >
                    <Text style={styles.moveButtonText}>
                      MOVE TO BAG
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() =>
                      removeSavedItem(
                        item.id,
                        item.size,
                        item.color
                      )
                    }
                  >
                    <Text style={styles.removeButton}>
                      REMOVE
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    header: {
      height: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      borderBottomWidth: 1,
      borderBottomColor: colors.backgroundSelected,
    },

    backButton: {
      fontSize: 35,
      color: colors.text,
    },

    headerTitle: {
      fontSize: 18,
      fontWeight: '900',
      color: colors.text,
    },

    content: {
      padding: 16,
      flexGrow: 1,
    },

    sectionTitle: {
      fontSize: 17,
      fontWeight: '900',
      color: colors.text,
      marginBottom: 15,
    },

    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 70,
    },

    emptyIcon: {
      fontSize: 65,
    },

    emptyTitle: {
      fontSize: 21,
      fontWeight: '900',
      marginTop: 20,
      color: colors.text,
    },

    emptyText: {
      color: colors.secondaryText,
      marginTop: 10,
      textAlign: 'center',
    },

    shopButton: {
      backgroundColor: colors.text,
      padding: 15,
      paddingHorizontal: 30,
      marginTop: 25,
      borderRadius: 6,
    },

    shopButtonText: {
      color: colors.background,
      fontWeight: '900',
    },

    cartItem: {
      flexDirection: 'row',
      padding: 12,
      backgroundColor: colors.card,
      borderRadius: 8,
      marginBottom: 15,
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
    },

    productImage: {
      width: 115,
      height: 145,
      borderRadius: 6,
      backgroundColor: colors.backgroundElement,
    },

    productDetails: {
      flex: 1,
      marginLeft: 13,
    },

    brand: {
      fontSize: 15,
      fontWeight: '900',
      color: colors.text,
    },

    productName: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 5,
    },

    variant: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 6,
    },

    price: {
      fontSize: 15,
      fontWeight: '900',
      marginTop: 8,
      color: colors.text,
    },

    quantityContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 10,
      marginBottom: 8,
    },

    quantityButton: {
      width: 28,
      height: 28,
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 4,
    },

    quantityText: {
      fontSize: 18,
      color: colors.text,
    },

    quantity: {
      marginHorizontal: 15,
      fontWeight: '800',
      color: colors.text,
    },

    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      marginTop: 8,
    },

    saveButton: {
      color: colors.secondaryText,
      fontWeight: '900',
      fontSize: 11,
      marginRight: 15,
    },

    removeButton: {
      color: colors.secondaryText,
      fontWeight: '900',
      fontSize: 11,
      marginTop: 8,
    },

    billContainer: {
      padding: 16,
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
      borderRadius: 8,
      marginTop: 10,
      backgroundColor: colors.card,
    },

    billTitle: {
      fontSize: 15,
      fontWeight: '900',
      marginBottom: 15,
      color: colors.text,
    },

    billRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginVertical: 8,
    },

    billText: {
      fontSize: 13,
      color: colors.secondaryText,
    },

    freeDelivery: {
      color: colors.secondaryText,
      fontWeight: '900',
    },

    divider: {
      height: 1,
      backgroundColor: colors.backgroundSelected,
      marginVertical: 10,
    },

    totalText: {
      fontSize: 16,
      fontWeight: '900',
      color: colors.text,
    },

    checkoutButton: {
      backgroundColor: colors.text,
      padding: 17,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 20,
      marginBottom: 20,
    },

    checkoutText: {
      color: colors.background,
      fontSize: 15,
      fontWeight: '900',
    },

    savedSection: {
      marginTop: 25,
      paddingTop: 15,
      borderTopWidth: 1,
      borderTopColor: colors.backgroundSelected,
    },

    savedEmptyContainer: {
      padding: 20,
      backgroundColor: colors.backgroundElement,
      borderRadius: 8,
      alignItems: 'center',
    },

    savedEmptyText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
    },

    savedHint: {
      color: colors.secondaryText,
      fontSize: 12,
      marginTop: 6,
      textAlign: 'center',
    },

    moveButton: {
      backgroundColor: colors.text,
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 5,
      alignSelf: 'flex-start',
      marginTop: 12,
    },

    moveButtonText: {
      color: colors.background,
      fontSize: 11,
      fontWeight: '900',
    },
  });