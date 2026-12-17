import { useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { useCart } from '../context/CartContext';
import { API_URL, getToken } from '../services/api';

export default function CheckoutScreen() {
  const router = useRouter();
  const { refreshCart } = useCart();
  const { theme } = useAppTheme();

  const colors = theme.colors;
  const styles = createStyles(colors);

  const [cart, setCart] = useState<any>(null);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddress, setSelectedAddress] = useState('');

  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [acceptingChanges, setAcceptingChanges] = useState(false);
  const [reviewInfo, setReviewInfo] = useState<any>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'COD' | 'MOCK'>('COD');

  // SAFELY PARSE API RESPONSE
  const parseResponse = async (
    response: Response,
    allowErrorResponse = false
  ) => {
    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        `Invalid server response. Check API endpoint. Response: ${responseText.slice(0, 150)}`
      );
    }

    if (!response.ok && !allowErrorResponse) {
      throw new Error(data.message || 'Something went wrong.');
    }

    return data;
  };

  // FETCH CART AND ADDRESSES
  const fetchCheckoutData = async () => {
    try {
      const token = await getToken();

      if (!token) {
        Alert.alert('Login Required', 'Please log in to continue.');
        router.replace('/login');
        return;
      }

      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [cartResponse, addressResponse] = await Promise.all([
        fetch(`${API_URL}/api/cart`, { headers }),
        fetch(`${API_URL}/api/addresses`, { headers }),
      ]);

      const cartData = await parseResponse(cartResponse);
      const addressData = await parseResponse(addressResponse);

      setCart(cartData);

      const savedAddresses = addressData.addresses || [];

      setAddresses(savedAddresses);

      const defaultAddress = savedAddresses.find(
        (address: any) => address.isDefault
      );

      if (defaultAddress) {
        setSelectedAddress(defaultAddress._id);
      } else if (savedAddresses.length > 0) {
        setSelectedAddress(savedAddresses[0]._id);
      }
    } catch (error: any) {
      console.log('Checkout loading error:', error);

      Alert.alert(
        'Error',
        error.message || 'Unable to load checkout details.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCheckoutData();
  }, []);

// ACCEPT PRICE AND STOCK CHANGES
  const acceptCartChanges = async () => {
    try {
      setAcceptingChanges(true);

      const token = await getToken();

      if (!token) {
        throw new Error('Please log in again.');
      }

      const response = await fetch(
        `${API_URL}/api/cart/review-changes/accept`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      setReviewInfo(null);

      await refreshCart();
      await fetchCheckoutData();

      Alert.alert(
        'Cart Updated',
        'Your cart has been updated with the latest prices and available products. Please review your order before placing it.'
      );
    } catch (error: any) {
      Alert.alert(
        'Update Failed',
        error.message || 'Unable to accept cart changes.'
      );
    } finally {
      setAcceptingChanges(false);
    }
  };

  // COMPLETE A MOCK PAYMENT (TEST MODE ONLY)
  const completeMockPayment = async (
    orderId: string,
    scenario: 'success' | 'failure'
  ) => {
    try {
      setPlacingOrder(true);

      const token = await getToken();

      if (!token) {
        Alert.alert('Login Required', 'Please log in again.');
        router.replace('/login');
        return;
      }

      const response = await fetch(`${API_URL}/api/payments/mock/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ orderId, scenario }),
      });

      const data = await parseResponse(response, true);

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Unable to complete test payment.');
      }

      setReviewInfo(null);
      await refreshCart();

      if (scenario === 'success') {
        Alert.alert(
          'Test Payment Successful!',
          `Your simulated payment was successful.
Order ID: ${orderId}

TEST MODE — NO REAL MONEY WAS CHARGED.`,
          [
            {
              text: 'Continue Shopping',
              onPress: () => router.replace('/'),
            },
          ]
        );
      } else {
        Alert.alert(
          'Test Payment Failed',
          `${data.message || 'The simulated payment was declined.'}

The test order was cancelled and reserved stock was restored. No real money was charged.`,
          [
            {
              text: 'Continue Shopping',
              onPress: () => router.replace('/'),
            },
          ]
        );
      }
    } catch (error: any) {
      console.log('Mock payment completion error:', error);
      Alert.alert(
        'Test Payment Error',
        error.message || 'Unable to complete the test payment.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  // PLACE ORDER
  const placeOrder = async () => {
    if (!selectedAddress) {
      Alert.alert('Select Address', 'Please select a delivery address.');
      return;
    }

    if (!cart || !cart.items || cart.items.length === 0) {
      Alert.alert('Empty Cart', 'Please add products to your bag.');
      return;
    }

    try {
      setPlacingOrder(true);

      const token = await getToken();

      if (!token) {
        Alert.alert('Login Required', 'Please log in again.');
        router.replace('/login');
        return;
      }

      // MOCK PAYMENT: create a pending test order, then let the user
      // explicitly simulate either a successful or failed payment.
      if (selectedPaymentMethod === 'MOCK') {
        const mockResponse = await fetch(
          `${API_URL}/api/payments/mock/create-order`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              addressId: selectedAddress,
            }),
          }
        );

        const mockData = await parseResponse(mockResponse, true);

        if (mockResponse.status === 409 && mockData.requiresReview) {
          setReviewInfo(mockData);
          console.log('Cart requires review:', mockData);
          return;
        }

        if (!mockResponse.ok || !mockData.success || !mockData.order?._id) {
          throw new Error(
            mockData.message || 'Unable to create the test payment order.'
          );
        }

        setReviewInfo(null);

        const mockOrderId = mockData.order._id;
        const mockAmount = mockData.order.totalAmount;

        Alert.alert(
          'TEST PAYMENT — NO REAL MONEY',
          `Test order created successfully.

Amount: ₹${mockAmount}
Order ID: ${mockOrderId}

Choose an outcome to simulate. No card, UPI, or bank details are required.`,
          [
            {
              text: 'Simulate Success',
              onPress: () => completeMockPayment(mockOrderId, 'success'),
            },
            {
              text: 'Simulate Failure',
              style: 'destructive',
              onPress: () => completeMockPayment(mockOrderId, 'failure'),
            },
            {
              text: 'Later',
              style: 'cancel',
            },
          ]
        );

        return;
      }

      // EXISTING CASH ON DELIVERY ORDER FLOW
      const response = await fetch(`${API_URL}/api/orders/place`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          addressId: selectedAddress,
        }),
      });

      // IMPORTANT: Read the response before checking HTTP status.
      // A 409 response may contain cart price/stock review information.
      const data = await parseResponse(response, true);

      // HANDLE CART PRICE OR STOCK CHANGES
      if (response.status === 409 && data.requiresReview) {
        setReviewInfo(data);

        console.log('Cart requires review:', data);

        return;
      }

      if (!response.ok) {
        throw new Error(data.message || 'Unable to place your order.');
      }

      setReviewInfo(null);

      await refreshCart();

      Alert.alert(
        'Order Placed Successfully!',
        `Your order has been placed.\nOrder ID: ${data.order._id}\nTotal: ₹${data.order.totalAmount}`,
        [
          {
            text: 'Continue Shopping',
            onPress: () => router.replace('/'),
          },
        ]
      );
    } catch (error: any) {
      console.log('Order placement error:', error);

      Alert.alert(
        'Order Failed',
        error.message || 'Something went wrong.'
      );
    } finally {
      setPlacingOrder(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading Checkout...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.heading}>Checkout</Text>

        {/* PRICE AND STOCK REVIEW */}
        {reviewInfo && (
          <View style={styles.reviewSection}>
            <Text style={styles.reviewTitle}>
              Please Review Your Cart
            </Text>

            <Text style={styles.reviewMessage}>
              Some product details have changed. Please review the
              information below before continuing.
            </Text>

            {reviewInfo.priceChanges?.length > 0 && (
              <View style={styles.warningBox}>
                <Text style={styles.warningHeading}>
                  Price Changes
                </Text>

                {reviewInfo.priceChanges.map(
                  (item: any, index: number) => (
                    <View key={`${item.productId}-${index}`}>
                      <Text style={styles.warningProduct}>
                        {item.name}
                      </Text>

                      <Text style={styles.warningText}>
                        Previous price: ₹{item.oldPrice}
                      </Text>

                      <Text style={styles.warningText}>
                        Current price: ₹{item.newPrice}
                      </Text>
                    </View>
                  )
                )}
              </View>
            )}

            {reviewInfo.unavailableItems?.length > 0 && (
              <View style={styles.unavailableBox}>
                <Text style={styles.warningHeading}>
                  Unavailable Products
                </Text>

                {reviewInfo.unavailableItems.map(
                  (item: any, index: number) => (
                    <View key={`${item.productId}-${index}`}>
                      <Text style={styles.warningProduct}>
                        {item.name}
                      </Text>

                      <Text style={styles.warningText}>
                        {item.reason}
                      </Text>
                    </View>
                  )
                )}
              </View>
            )}

            <Text style={styles.updatedTotal}>
              Updated Total: ₹{reviewInfo.updatedTotalAmount || 0}
             </Text>

            <Text style={styles.reviewHint}>
              Your order has not been placed. Accept the changes to
              update your cart and continue.
            </Text>

            <TouchableOpacity
              style={[
                styles.reviewButton,
                acceptingChanges && styles.disabledButton,
              ]}
              onPress={acceptCartChanges}
              disabled={acceptingChanges}
            >
              <Text style={styles.reviewButtonText}>
                {acceptingChanges
                  ? 'UPDATING CART...'
                  : 'ACCEPT CHANGES & UPDATE CART'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.push('/cart')}
              disabled={acceptingChanges}
            >
              <Text style={styles.backButtonText}>
                BACK TO CART
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* DELIVERY ADDRESS */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Address</Text>

          {addresses.length === 0 ? (
            <View>
              <Text style={styles.emptyText}>
                No saved addresses found.
              </Text>

              <TouchableOpacity
                style={styles.addAddressButton}
                onPress={() => router.push('/addresses')}
              >
                <Text style={styles.addAddressText}>
                  + Add New Address
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            addresses.map((address) => (
              <TouchableOpacity
                key={address._id}
                style={[
                  styles.addressCard,
                  selectedAddress === address._id &&
                    styles.selectedCard,
                ]}
                onPress={() => setSelectedAddress(address._id)}
              >
                <View style={styles.addressHeader}>
                  <Text style={styles.addressName}>
                    {address.fullName}
                  </Text>

                  <Text style={styles.radio}>
                    {selectedAddress === address._id ? '🔘' : '⚪'}
                  </Text>
                </View>

                <Text style={styles.addressText}>
                  {address.houseNo}, {address.street},{' '}
                  {address.locality}, {address.city},{' '}
                  {address.state} - {address.pincode}
                </Text>

                <Text style={styles.addressText}>
                  Mobile: {address.mobile}
                </Text>

                <Text style={styles.addressType}>
                  {address.addressType}
                  {address.isDefault ? ' • DEFAULT' : ''}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* ORDER ITEMS */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order Summary</Text>

          {cart?.items?.map((item: any, index: number) => (
            <View
              key={`${item.product?._id || index}-${item.size}-${item.color || ''}-${index}`}
              style={styles.productCard}
            >
              <Image
                source={{ uri: item.product?.image }}
                style={styles.productImage}
              />

              <View style={styles.productDetails}>
                <Text style={styles.productName}>
                  {item.product?.name}
                </Text>

                <Text style={styles.brand}>
                  {item.product?.brand || ''}
                </Text>

                <Text style={styles.productInfo}>
                  Size: {item.size}
                </Text>

                {item.color ? (
                  <Text style={styles.productInfo}>
                    Color: {item.color}
                  </Text>
                ) : null}

                <Text style={styles.productInfo}>
                  Quantity: {item.quantity}
                </Text>

                <Text style={styles.price}>
                  ₹{item.subtotal}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* PAYMENT METHOD */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>

          <TouchableOpacity
            style={[
              styles.paymentCard,
              selectedPaymentMethod === 'COD' && styles.selectedPaymentCard,
              selectedPaymentMethod !== 'COD' && styles.unselectedPaymentCard,
            ]}
            onPress={() => setSelectedPaymentMethod('COD')}
            activeOpacity={0.8}
           >
            <Text style={styles.paymentIcon}>💵</Text>

            <View style={styles.paymentCardContent}>
              <Text style={styles.paymentTitle}>Cash on Delivery</Text>
              <Text style={styles.paymentSubtitle}>
                Pay when your order arrives.
              </Text>
            </View>

            <Text style={styles.radio}>
              {selectedPaymentMethod === 'COD' ? '🔘' : '⚪'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.paymentCard,
              styles.mockPaymentCard,
              selectedPaymentMethod === 'MOCK' && styles.selectedPaymentCard,
              selectedPaymentMethod !== 'MOCK' && styles.unselectedPaymentCard,
            ]}
            onPress={() => setSelectedPaymentMethod('MOCK')}
            activeOpacity={0.8}
          >
            <Text style={styles.paymentIcon}>🧪</Text>

            <View style={styles.paymentCardContent}>
              <Text style={styles.paymentTitle}>Test Payment (Mock)</Text>
              <Text style={styles.paymentSubtitle}>
                Simulate payment success or failure.
              </Text>
              <Text style={styles.testModeLabel}>
                TEST MODE — NO REAL MONEY
              </Text>
            </View>

            <Text style={styles.radio}>
              {selectedPaymentMethod === 'MOCK' ? '🔘' : '⚪'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* PRICE DETAILS */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Price Details</Text>

          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Total Items</Text>
            <Text style={styles.priceValue}>
              {cart?.totalItems || 0}
            </Text>
          </View>

          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>Delivery Fee</Text>
            <Text style={styles.free}>FREE</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.priceRow}>
            <Text style={styles.totalLabel}>Total Amount</Text>

            <Text style={styles.totalPrice}>
              ₹{cart?.totalAmount || 0}
            </Text>
          </View>
        </View>

        {/* PLACE ORDER BUTTON */}
        <TouchableOpacity
          style={[
            styles.placeOrderButton,
            (placingOrder ||
              !cart?.items?.length ||
              !selectedAddress ||
              reviewInfo) &&
              styles.disabledButton,
          ]}
          onPress={placeOrder}
          disabled={
            placingOrder ||
            !cart?.items?.length ||
            !selectedAddress ||
            Boolean(reviewInfo)
          }
        >
          <Text style={styles.placeOrderText}>
            {placingOrder
              ? 'Placing Order...'
              : reviewInfo
                ? 'REVIEW CART CHANGES FIRST'
                : selectedPaymentMethod === 'MOCK'
                  ? 'CREATE TEST PAYMENT'
                  : 'PLACE ORDER'}
          </Text>
        </TouchableOpacity>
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

    center: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },

    loadingText: {
      marginTop: 12,
      color: colors.secondaryText,
    },

    heading: {
      fontSize: 26,
      fontWeight: 'bold',
      color: colors.text,
      padding: 20,
    },

    section: {
      backgroundColor: colors.card,
      marginHorizontal: 12,
      marginBottom: 12,
      padding: 16,
      borderRadius: 10,
    },

    sectionTitle: {
      fontSize: 18,
      fontWeight: 'bold',
      marginBottom: 15,
      color: colors.text,
    },

    reviewSection: {
      backgroundColor: colors.card,
      marginHorizontal: 12,
      marginBottom: 12,
      padding: 16,
      borderRadius: 10,
       borderWidth: 1,
      borderColor: '#ffb347',
    },

    reviewTitle: {
      fontSize: 19,
      fontWeight: 'bold',
      color: '#d99025',
    },

    reviewMessage: {
      color: colors.secondaryText,
      marginTop: 8,
      lineHeight: 20,
    },

    warningBox: {
      backgroundColor: colors.backgroundElement,
      padding: 12,
      borderRadius: 8,
      marginTop: 12,
    },

    unavailableBox: {
      backgroundColor: colors.backgroundSelected,
      padding: 12,
      borderRadius: 8,
      marginTop: 12,
    },

    warningHeading: {
      fontSize: 15,
      fontWeight: 'bold',
      color: colors.text,
      marginBottom: 8,
    },

    warningProduct: {
      fontWeight: 'bold',
      color: colors.text,
      marginTop: 5,
    },

    warningText: {
      color: colors.secondaryText,
      fontSize: 13,
      marginTop: 4,
    },

    updatedTotal: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colors.primary,
      marginTop: 15,
    },

    reviewHint: {
      color: colors.secondaryText,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 10,
    },

    reviewButton: {
      backgroundColor: colors.primary,
      padding: 14,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 15,
    },

    reviewButtonText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
      fontSize: 13,
    },

    backButton: {
      padding: 13,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 8,
      borderWidth: 1,
      borderColor: colors.primary,
    },

    backButtonText: {
      color: colors.primary,
      fontWeight: 'bold',
    },

    addressCard: {
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
      padding: 14,
      borderRadius: 8,
      marginBottom: 10,
    },

    selectedCard: {
      borderColor: colors.primary,
      backgroundColor: colors.backgroundElement,
    },

    addressHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },

    addressName: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
    },

    radio: {
      fontSize: 18,
    },

    addressText: {
      fontSize: 13,
      color: colors.secondaryText,
      marginTop: 6,
    },

    addressType: {
      color: colors.primary,
      fontWeight: 'bold',
      marginTop: 8,
      fontSize: 12,
    },

    emptyText: {
      color: colors.secondaryText,
      marginBottom: 12,
    },

    addAddressButton: {
      backgroundColor: colors.primary,
      padding: 12,
      borderRadius: 6,
      alignItems: 'center',
    },

    addAddressText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
    },

    productCard: {
      flexDirection: 'row',
      marginBottom: 15,
    },

    productImage: {
      width: 95,
      height: 115,
      borderRadius: 8,
      backgroundColor: colors.backgroundElement,
    },

    productDetails: {
      flex: 1,
      marginLeft: 14,
    },

    productName: {
      fontSize: 15,
      fontWeight: 'bold',
      color: colors.text,
    },

    brand: {
      color: colors.secondaryText,
      marginTop: 4,
    },

    productInfo: {
      color: colors.secondaryText,
      fontSize: 13,
      marginTop: 5,
    },

    price: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
      marginTop: 6,
    },

    paymentCard: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderRadius: 8,
      padding: 14,
      marginBottom: 10,
    },

    selectedPaymentCard: {
      borderColor: colors.primary,
      backgroundColor: colors.backgroundElement,
    },

    unselectedPaymentCard: {
      borderColor: colors.backgroundSelected,
    },

    mockPaymentCard: {
      marginBottom: 0,
    },

    paymentCardContent: {
      flex: 1,
    },

    testModeLabel: {
      color: '#D97706',
      fontSize: 11,
      fontWeight: '900',
       marginTop: 6,
    },

    paymentIcon: {
      fontSize: 25,
      marginRight: 12,
    },

    paymentTitle: {
      fontWeight: 'bold',
      color: colors.text,
    },

    paymentSubtitle: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 4,
    },

    priceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 12,
    },

    priceLabel: {
      color: colors.secondaryText,
    },

    priceValue: {
      color: colors.text,
    },

    free: {
      color: '#2EAD63',
      fontWeight: 'bold',
    },

    divider: {
      height: 1,
      backgroundColor: colors.backgroundSelected,
      marginVertical: 8,
    },

    totalLabel: {
      fontSize: 17,
      fontWeight: 'bold',
      color: colors.text,
    },

    totalPrice: {
      fontSize: 18,
      fontWeight: 'bold',
      color: colors.primary,
    },

    placeOrderButton: {
      backgroundColor: colors.primary,
      margin: 15,
      padding: 17,
      borderRadius: 8,
      alignItems: 'center',
    },

    disabledButton: {
      opacity: 0.5,
    },

    placeOrderText: {
      color: '#FFFFFF',
      fontWeight: 'bold',
      fontSize: 16,
    },
  });
