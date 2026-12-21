import { useCallback, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';

import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { useCart } from '../context/CartContext';
import { API_URL, getToken } from '../services/api';

type MockPaymentInfo = {
  orderId: string;
  amount: number;
};

export default function CheckoutScreen() {
  const router = useRouter();

  const params = useLocalSearchParams<{
    mode?: string | string[];
    productId?: string | string[];
    size?: string | string[];
    color?: string | string[];
  }>();

  const getParamValue = (
    value: string | string[] | undefined
  ) => Array.isArray(value) ? value[0] : value || '';

  const mode = getParamValue(params.mode);
  const productId = getParamValue(params.productId);
  const selectedSize = getParamValue(params.size);
  const selectedColor = getParamValue(params.color);

  const isDirectPurchase =
    mode === 'direct' && Boolean(productId);

  const goBackSafely = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const { refreshCart } = useCart();
  const { theme } = useAppTheme();

  const colors = theme.colors;
  const styles = createStyles(colors);

  const [cart, setCart] = useState<any>(null);
  const [directProduct, setDirectProduct] = useState<any>(null);

  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddress, setSelectedAddress] = useState('');

  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [acceptingChanges, setAcceptingChanges] = useState(false);

  const [reviewInfo, setReviewInfo] = useState<any>(null);

  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<'COD' | 'MOCK'>('COD');

  const [mockPayment, setMockPayment] =
    useState<MockPaymentInfo | null>(null);

  // CROSS-PLATFORM MESSAGE
  const showMessage = (
    title: string,
    message: string,
    onContinue?: () => void
  ) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
      onContinue?.();
      return;
    }

    Alert.alert(
      title,
      message,
      onContinue
        ? [{ text: 'Continue Shopping', onPress: onContinue }]
        : [{ text: 'OK' }]
    );
  };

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

  // FETCH CHECKOUT DATA
  // Direct purchase fetches only the selected product and addresses.
  // Normal checkout fetches the cart and addresses.
  const fetchCheckoutData = useCallback(async () => {
    try {
      const token = await getToken();

      if (!token) {
        showMessage(
          'Login Required',
          'Please log in to continue.',
          () => router.replace('/login')
        );

        if (Platform.OS !== 'web') {
          router.replace('/login');
        }

        return;
      }

      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const addressRequest = fetch(
        `${API_URL}/api/addresses`,
        { headers }
      );

      if (isDirectPurchase) {
        const productRequest = fetch(
          `${API_URL}/api/products/${productId}`,
          { headers }
        );

        const [addressResponse, productResponse] =
          await Promise.all([
            addressRequest,
            productRequest,
          ]);

        const addressData = await parseResponse(addressResponse);
        const productData = await parseResponse(productResponse);

        const product =
          productData.product ||
          productData.data?.product ||
          productData.data ||
          productData;

        if (!product || !product._id) {
          throw new Error(
            'Unable to find the selected product.'
          );
        }

        setDirectProduct(product);

        // Do not fetch or modify the cart in direct purchase mode.
        setCart(null);
        setReviewInfo(null);

        const savedAddresses = addressData.addresses || [];

        setAddresses(savedAddresses);

        const defaultAddress = savedAddresses.find(
          (address: any) => address.isDefault
        );

        if (defaultAddress) {
          setSelectedAddress(defaultAddress._id);
        } else if (savedAddresses.length > 0) {
          setSelectedAddress(savedAddresses[0]._id);
        } else {
          setSelectedAddress('');
        }
      } else {
        const cartRequest = fetch(
          `${API_URL}/api/cart`,
          { headers }
        );

        const [cartResponse, addressResponse] =
          await Promise.all([
            cartRequest,
            addressRequest,
          ]);

        const cartData = await parseResponse(cartResponse);
        const addressData = await parseResponse(addressResponse);

        setCart(cartData);
        setDirectProduct(null);

        const savedAddresses = addressData.addresses || [];

        setAddresses(savedAddresses);

        const defaultAddress = savedAddresses.find(
          (address: any) => address.isDefault
        );

        if (defaultAddress) {
          setSelectedAddress(defaultAddress._id);
        } else if (savedAddresses.length > 0) {
          setSelectedAddress(savedAddresses[0]._id);
        } else {
          setSelectedAddress('');
        }
      }
    } catch (error: any) {
      console.log('Checkout loading error:', error);

      showMessage(
        'Error',
        error.message || 'Unable to load checkout details.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    isDirectPurchase,
    productId,
    router,
  ]);

  // REFRESH CHECKOUT EVERY TIME THE SCREEN OPENS
  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchCheckoutData();
    }, [fetchCheckoutData])
  );

  // ACCEPT PRICE AND STOCK CHANGES
  // Only available for normal cart checkout.
  const acceptCartChanges = async () => {
    if (isDirectPurchase) {
      return;
    }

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

      await parseResponse(response);

      setReviewInfo(null);

      await refreshCart();
      await fetchCheckoutData();

      showMessage(
        'Cart Updated',
        'Your cart has been updated with the latest prices and available products. Please review your order before placing it.'
      );
    } catch (error: any) {
      showMessage(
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
      setMockPayment(null);
      setPlacingOrder(true);

      const token = await getToken();

      if (!token) {
        showMessage(
          'Login Required',
          'Please log in again.',
          () => router.replace('/login')
        );

        if (Platform.OS !== 'web') {
          router.replace('/login');
        }

        return;
      }

      const response = await fetch(
        `${API_URL}/api/payments/mock/complete`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ orderId, scenario }),
        }
      );

      const data = await parseResponse(response, true);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to complete test payment.'
        );
      }

      setReviewInfo(null);

      // A direct purchase must never refresh or modify the cart.
      if (!isDirectPurchase) {
        await refreshCart();
      }

      if (scenario === 'success') {
        showMessage(
          'Test Payment Successful!',
          `Your simulated payment was successful.\nOrder ID: ${orderId}\n\nTEST MODE — NO REAL MONEY WAS CHARGED.`,
          () => router.replace('/')
        );
      } else {
        showMessage(
          'Test Payment Failed',
          `${data.message || 'The simulated payment was declined.'}\n\nThe test order was cancelled and reserved stock was restored. No real money was charged.`,
          () => router.replace('/')
        );
      }
    } catch (error: any) {
      console.log('Mock payment completion error:', error);

      showMessage(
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
      showMessage(
        'Select Address',
        'Please select a delivery address.'
      );
      return;
    }

    // Validate the correct checkout mode.
    if (isDirectPurchase) {
      if (!directProduct) {
        showMessage(
          'Product Unavailable',
          'Unable to load the selected product. Please try again.'
        );
        return;
      }

      if (!selectedSize) {
        showMessage(
          'Select Size',
          'Please select a product size.'
        );
        return;
      }
    } else {
      if (!cart || !cart.items || cart.items.length === 0) {
        showMessage(
          'Empty Cart',
          'Please add products to your bag.'
        );
        return;
      }
    }

    try {
      setPlacingOrder(true);

      const token = await getToken();

      if (!token) {
        showMessage(
          'Login Required',
          'Please log in again.',
          () => router.replace('/login')
        );

        if (Platform.OS !== 'web') {
          router.replace('/login');
        }

        return;
      }

      // DIRECT BUY NOW REQUEST DATA
      const directOrderBody = {
        addressId: selectedAddress,
        productId,
        size: selectedSize,
        color: selectedColor,
        quantity: 1,
      };

      // MOCK PAYMENT
      if (selectedPaymentMethod === 'MOCK') {
        const mockEndpoint = isDirectPurchase
          ? `${API_URL}/api/payments/mock/create-direct-order`
          : `${API_URL}/api/payments/mock/create-order`;

        const mockResponse = await fetch(mockEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(
            isDirectPurchase
              ? directOrderBody
              : {
                  addressId: selectedAddress,
                }
          ),
        });

        const mockData = await parseResponse(
          mockResponse,
          true
        );

        // Cart review is only applicable to normal checkout.
        if (
          !isDirectPurchase &&
          mockResponse.status === 409 &&
          mockData.requiresReview
        ) {
          setReviewInfo(mockData);
          console.log('Cart requires review:', mockData);
          return;
        }

        if (
          !mockResponse.ok ||
          !mockData.success ||
          !mockData.order?._id
        ) {
          throw new Error(
            mockData.message ||
              'Unable to create the test payment order.'
          );
        }

        setReviewInfo(null);

        setMockPayment({
          orderId: mockData.order._id,
          amount: mockData.order.totalAmount,
        });

        return;
      }

      // CASH ON DELIVERY
      const orderEndpoint = isDirectPurchase
        ? `${API_URL}/api/orders/buy-now`
        : `${API_URL}/api/orders/place`;

      const response = await fetch(orderEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          isDirectPurchase
            ? directOrderBody
            : {
                addressId: selectedAddress,
              }
        ),
      });

      const data = await parseResponse(response, true);

      // HANDLE CART PRICE OR STOCK CHANGES
      if (
        !isDirectPurchase &&
        response.status === 409 &&
        data.requiresReview
      ) {
        setReviewInfo(data);
        console.log('Cart requires review:', data);
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to place your order.'
        );
      }

      setReviewInfo(null);

      // Direct purchase must preserve the existing cart.
      if (!isDirectPurchase) {
        await refreshCart();
      }

      showMessage(
        'Order Placed Successfully!',
        `Your order has been placed.\nOrder ID: ${data.order._id}\nTotal: ₹${data.order.totalAmount}`,
        () => router.replace('/')
      );
    } catch (error: any) {
      console.log('Order placement error:', error);

      showMessage(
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

  const checkoutItems = isDirectPurchase
    ? directProduct
      ? [
          {
            product: directProduct,
            size: selectedSize,
            color: selectedColor,
            quantity: 1,
            subtotal: Number(directProduct.price),
          },
        ]
      : []
    : cart?.items || [];

  const checkoutTotal = isDirectPurchase
    ? Number(directProduct?.price || 0)
    : Number(cart?.totalAmount || 0);

  const checkoutItemCount = isDirectPurchase
    ? directProduct
      ? 1
      : 0
    : Number(cart?.totalItems || 0);

  const canPlaceOrder =
    isDirectPurchase
      ? Boolean(directProduct && selectedAddress && selectedSize)
      : Boolean(cart?.items?.length && selectedAddress);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.headingRow}>
          <TouchableOpacity
            style={styles.headerBackButton}
            onPress={goBackSafely}
          >
            <Text style={styles.headerBackText}>‹</Text>
          </TouchableOpacity>

          <Text style={styles.heading}>
            {isDirectPurchase ? 'Buy Now Checkout' : 'Checkout'}
          </Text>
        </View>

        {isDirectPurchase && (
          <View style={styles.directPurchaseBanner}>
            <Text style={styles.directPurchaseBannerTitle}>
              DIRECT PURCHASE
            </Text>

            <Text style={styles.directPurchaseBannerText}>
              Only the selected product will be ordered. Your
              shopping bag will remain unchanged.
            </Text>
          </View>
        )}

        {/* PRICE AND STOCK REVIEW */}
        {!isDirectPurchase && reviewInfo && (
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
                        {item.name || item.productId}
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
          <Text style={styles.sectionTitle}>
            {isDirectPurchase ? 'Selected Product' : 'Order Summary'}
          </Text>

          {checkoutItems.map((item: any, index: number) => {
            const product = item.product || {};

            return (
              <View
                key={
                  `${product._id || index}-${item.size}-${item.color || ''}-${index}`
                }
                style={styles.productCard}
              >
                <Image
                  source={{
                    uri: product.image || undefined,
                  }}
                  style={styles.productImage}
                />

                <View style={styles.productDetails}>
                  <Text style={styles.productName}>
                    {product.name}
                  </Text>

                  <Text style={styles.brand}>
                    {product.brand || ''}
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
            );
          })}

          {isDirectPurchase && !directProduct && (
            <Text style={styles.emptyText}>
              Unable to load the selected product.
            </Text>
          )}
        </View>

        {/* PAYMENT METHOD */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Method</Text>

          <TouchableOpacity
            style={[
              styles.paymentCard,
              selectedPaymentMethod === 'COD' &&
                styles.selectedPaymentCard,
              selectedPaymentMethod !== 'COD' &&
                styles.unselectedPaymentCard,
            ]}
            onPress={() => setSelectedPaymentMethod('COD')}
            activeOpacity={0.8}
          >
            <Text style={styles.paymentIcon}>💵</Text>

            <View style={styles.paymentCardContent}>
              <Text style={styles.paymentTitle}>
                Cash on Delivery
              </Text>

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
              selectedPaymentMethod === 'MOCK' &&
                styles.selectedPaymentCard,
              selectedPaymentMethod !== 'MOCK' &&
                styles.unselectedPaymentCard,
            ]}
            onPress={() => setSelectedPaymentMethod('MOCK')}
            activeOpacity={0.8}
          >
            <Text style={styles.paymentIcon}>🧪</Text>

            <View style={styles.paymentCardContent}>
              <Text style={styles.paymentTitle}>
                Test Payment (Mock)
              </Text>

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
              {checkoutItemCount}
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
              ₹{checkoutTotal}
            </Text>
          </View>
        </View>

        {/* PLACE ORDER BUTTON */}
        <TouchableOpacity
          style={[
            styles.placeOrderButton,
            (placingOrder ||
              !canPlaceOrder ||
              Boolean(reviewInfo)) &&
              styles.disabledButton,
          ]}
          onPress={placeOrder}
          disabled={
            placingOrder ||
            !canPlaceOrder ||
            Boolean(reviewInfo)
          }
        >
          <Text style={styles.placeOrderText}>
            {placingOrder
              ? 'Placing Order...'
              : reviewInfo
                ? 'REVIEW CART CHANGES FIRST'
                : isDirectPurchase
                  ? selectedPaymentMethod === 'MOCK'
                    ? 'BUY NOW - TEST PAYMENT'
                    : 'BUY NOW'
                  : selectedPaymentMethod === 'MOCK'
                    ? 'CREATE TEST PAYMENT'
                    : 'PLACE ORDER'}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* MOCK PAYMENT MODAL */}
      <Modal
        visible={Boolean(mockPayment)}
        transparent
        animationType="fade"
        onRequestClose={() => setMockPayment(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalIcon}>🧪</Text>

            <Text style={styles.modalTitle}>
              Test Payment
            </Text>

            <Text style={styles.modalWarning}>
              TEST MODE — NO REAL MONEY
            </Text>

            <Text style={styles.modalDescription}>
              Your test order has been created successfully.
            </Text>

            <View style={styles.modalAmountBox}>
              <Text style={styles.modalAmountLabel}>
                Payment Amount
              </Text>

              <Text style={styles.modalAmount}>
                ₹{mockPayment?.amount}
              </Text>
            </View>

            <Text style={styles.modalOrderId}>
              Order ID: {mockPayment?.orderId}
            </Text>

            <Text style={styles.modalInstructions}>
              Choose an outcome to simulate. No card, UPI, or bank
              details are required.
            </Text>

            <TouchableOpacity
              style={[
                styles.modalSuccessButton,
                placingOrder && styles.disabledButton,
              ]}
              disabled={placingOrder}
              onPress={() => {
                if (mockPayment) {
                  completeMockPayment(
                    mockPayment.orderId,
                    'success'
                  );
                }
              }}
            >
              <Text style={styles.modalButtonText}>
                {placingOrder
                  ? 'PROCESSING...'
                  : '✓ SIMULATE SUCCESS'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modalFailureButton,
                placingOrder && styles.disabledButton,
              ]}
              disabled={placingOrder}
              onPress={() => {
                if (mockPayment) {
                  completeMockPayment(
                    mockPayment.orderId,
                    'failure'
                  );
                }
              }}
            >
              <Text style={styles.modalButtonText}>
                ✕ SIMULATE FAILURE
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalLaterButton}
              disabled={placingOrder}
              onPress={() => setMockPayment(null)}
            >
              <Text style={styles.modalLaterText}>
                LATER
              </Text>
            </TouchableOpacity>

            <Text style={styles.modalFooter}>
              This is a simulated transaction. No real payment will
              be collected.
            </Text>
          </View>
        </View>
      </Modal>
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

    headingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 15,
      paddingVertical: 15,
    },

    headerBackButton: {
      width: 38,
      height: 38,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 8,
    },

    headerBackText: {
      fontSize: 34,
      color: colors.text,
      lineHeight: 38,
    },

    heading: {
      fontSize: 26,
      fontWeight: 'bold',
      color: colors.text,
    },

    directPurchaseBanner: {
      backgroundColor: colors.backgroundElement,
      borderWidth: 1,
      borderColor: colors.primary,
      marginHorizontal: 12,
      marginBottom: 12,
      padding: 14,
      borderRadius: 10,
    },

    directPurchaseBannerTitle: {
      color: colors.primary,
      fontWeight: '900',
      fontSize: 13,
    },

    directPurchaseBannerText: {
      color: colors.secondaryText,
      marginTop: 5,
      fontSize: 13,
      lineHeight: 19,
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

    // MOCK PAYMENT MODAL
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.7)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },

    modalCard: {
      width: '100%',
      maxWidth: 430,
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 24,
      alignItems: 'center',
      elevation: 10,
    },

    modalIcon: {
      fontSize: 42,
      marginBottom: 8,
    },

    modalTitle: {
      fontSize: 24,
      fontWeight: 'bold',
      color: colors.text,
      textAlign: 'center',
    },

    modalWarning: {
      color: '#D97706',
      fontWeight: '900',
      fontSize: 12,
      marginTop: 8,
    },

    modalDescription: {
      color: colors.secondaryText,
      fontSize: 14,
      textAlign: 'center',
      marginTop: 14,
    },

    modalAmountBox: {
      width: '100%',
      backgroundColor: colors.backgroundElement,
      padding: 16,
      borderRadius: 10,
      alignItems: 'center',
      marginTop: 18,
    },

    modalAmountLabel: {
      fontSize: 13,
      color: colors.secondaryText,
    },

    modalAmount: {
      fontSize: 28,
      fontWeight: 'bold',
      color: colors.primary,
      marginTop: 5,
    },

    modalOrderId: {
      color: colors.secondaryText,
      fontSize: 11,
      marginTop: 12,
      textAlign: 'center',
    },

    modalInstructions: {
      color: colors.secondaryText,
      fontSize: 13,
      lineHeight: 19,
      textAlign: 'center',
      marginTop: 12,
      marginBottom: 18,
    },

    modalSuccessButton: {
      width: '100%',
      backgroundColor: '#159447',
      padding: 15,
      borderRadius: 9,
      alignItems: 'center',
      marginBottom: 10,
    },

    modalFailureButton: {
      width: '100%',
      backgroundColor: '#D93636',
      padding: 15,
      borderRadius: 9,
      alignItems: 'center',
      marginBottom: 10,
    },

    modalButtonText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: 'bold',
    },

    modalLaterButton: {
      width: '100%',
      padding: 13,
      alignItems: 'center',
    },

    modalLaterText: {
      color: colors.secondaryText,
      fontWeight: 'bold',
      fontSize: 13,
    },

    modalFooter: {
      color: colors.secondaryText,
      fontSize: 10,
      textAlign: 'center',
      marginTop: 8,
      lineHeight: 15,
    },
  });