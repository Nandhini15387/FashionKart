import { useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { useCart } from '@/context/CartContext';
import { useAppTheme } from '@/context/ThemeContext';

import { API_URL, getToken } from '../services/api';

const BRAND_COLOR = '#E91E63';

const STATUS_FILTERS = [
  'All',
  'Placed',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const PAYMENT_FILTERS = [
  'All',
  'COD',
  'Razorpay',
];

// SAFELY PARSE SERVER RESPONSE
const parseResponse = async (response: Response) => {
  const responseText = await response.text();

  try {
    return JSON.parse(responseText);
  } catch {
    throw new Error(
      `Invalid server response. Check API endpoint. Response: ${responseText.slice(0, 150)}`
    );
  }
};

// CROSS-PLATFORM MESSAGE
const showMessage = (title: string, message: string) => {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
};

export default function OrdersScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const { refreshCart } = useCart();

  const styles = createStyles(theme.colors);

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [limit] = useState(5);

  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [statusFilter, setStatusFilter] = useState('All');
  const [paymentFilter, setPaymentFilter] = useState('All');

  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const [downloadingInvoiceId, setDownloadingInvoiceId] =
    useState<string | null>(null);

  const [reorderingOrderId, setReorderingOrderId] =
    useState<string | null>(null);

  // FETCH CUSTOMER ORDERS
  const fetchOrders = async (
    selectedPage = page,
    selectedStatus = statusFilter,
    selectedPayment = paymentFilter,
    selectedSort = sortOrder
  ) => {
    try {
      setLoading(true);

      const token = await getToken();

      if (!token) {
        router.replace('/login');
        return;
      }

      const params = new URLSearchParams({
        page: String(selectedPage),
        limit: String(limit),
        sortBy: 'createdAt',
        sortOrder: selectedSort,
      });

      if (selectedStatus !== 'All') {
        params.append('status', selectedStatus);
      }

      if (selectedPayment !== 'All') {
        params.append('paymentMethod', selectedPayment);
      }

      const response = await fetch(
        `${API_URL}/api/orders?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok) {
        throw new Error(data.message || 'Unable to fetch orders.');
      }

      setOrders(data.orders || []);

      setTotalOrders(data.pagination?.totalOrders || 0);

      setTotalPages(data.pagination?.totalPages || 0);
    } catch (error) {
      console.log('Orders Error:', error);

      showMessage(
        'Error',
        error instanceof Error
          ? error.message
          : 'Unable to load your orders.'
      );
    } finally {
      setLoading(false);
    }
  };

  // DOWNLOAD PDF INVOICE
  const downloadInvoice = async (orderId: string) => {
    try {
      setDownloadingInvoiceId(orderId);

      const token = await getToken();

      if (!token) {
        router.replace('/login');
        return;
      }

      const fileName = `FashionKart-Invoice-${orderId}.pdf`;

      // WEB: DOWNLOAD PDF DIRECTLY THROUGH THE BROWSER
      if (Platform.OS === 'web') {
        const response = await fetch(
          `${API_URL}/api/orders/${orderId}/invoice`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/pdf',
            },
          }
        );

        if (!response.ok) {
          let errorMessage = 'Unable to download the invoice.';

          try {
            const errorData = await response.json();
            errorMessage = errorData.message || errorMessage;
          } catch {
            // Keep the default error message.
          }

          throw new Error(errorMessage);
        }

        const blob = await response.blob();

        if (!blob.size) {
          throw new Error('The downloaded invoice is empty.');
        }

        const pdfHeader = await blob.slice(0, 5).text();

        if (pdfHeader !== '%PDF-') {
          throw new Error(
            'The downloaded file is not a valid PDF.'
          );
        }

        const objectUrl = window.URL.createObjectURL(blob);

        const link = document.createElement('a');

        link.href = objectUrl;
        link.download = fileName;
        link.style.display = 'none';

        document.body.appendChild(link);

        link.click();

        document.body.removeChild(link);

        window.setTimeout(() => {
          window.URL.revokeObjectURL(objectUrl);
        }, 1000);

        showMessage(
          'Invoice Downloaded',
          'Your FashionKart invoice has been downloaded. Check your Downloads folder.'
        );

        return;
      }

      // ANDROID / IOS: KEEP NATIVE DOWNLOAD AND SHARE
      const directory =
        FileSystem.cacheDirectory || FileSystem.documentDirectory;

      if (!directory) {
        throw new Error('Unable to access device storage.');
      }

      const fileUri = `${directory}${fileName}`;

      const downloadResult = await FileSystem.downloadAsync(
        `${API_URL}/api/orders/${orderId}/invoice`,
        fileUri,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (downloadResult.status !== 200) {
        throw new Error('Unable to download the invoice.');
      }

      const fileInfo = await FileSystem.getInfoAsync(
        downloadResult.uri
      );

      if (!fileInfo.exists || !fileInfo.size) {
        throw new Error('The downloaded invoice file is empty.');
      }

      const base64 = await FileSystem.readAsStringAsync(
        downloadResult.uri,
        {
          encoding: FileSystem.EncodingType.Base64,
        }
      );

      console.log('INVOICE FILE CHECK:', {
        status: downloadResult.status,
        size: fileInfo.size,
        startsWithPdf: base64.startsWith('JVBERi0'),
        contentType:
          downloadResult.headers?.['content-type'] ??
          downloadResult.headers?.['Content-Type'],
      });

      if (!base64.startsWith('JVBERi0')) {
        throw new Error(
          'The downloaded file is not a valid PDF. Please try again.'
        );
      }

      const sharingAvailable = await Sharing.isAvailableAsync();

      if (!sharingAvailable) {
        throw new Error(
          'PDF sharing is not available on this device.'
        );
      }

      await Sharing.shareAsync(downloadResult.uri, {
        mimeType: 'application/pdf',
        dialogTitle: 'FashionKart Invoice',
        UTI: 'com.adobe.pdf',
      });

    } catch (error: any) {
      console.log('Invoice Download Error:', error);

      showMessage(
        'Invoice Download Failed',
        error.message || 'Unable to download your invoice.'
      );
    } finally {
      setDownloadingInvoiceId(null);
    }
  };

  // REORDER PREVIOUS ORDER
  const reorderOrder = async (orderId: string) => {
    try {
      setReorderingOrderId(orderId);

      const token = await getToken();

      if (!token) {
        router.replace('/login');
        return;
      }

      const response = await fetch(
        `${API_URL}/api/cart/reorder/${orderId}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok) {
        throw new Error(
          data.message || 'Unable to reorder this order.'
        );
      }

      await refreshCart();

      const addedCount = Number(data.addedCount || 0);
      const skippedCount = Number(data.skippedCount || 0);

      const skippedItems = Array.isArray(data.skippedItems)
        ? data.skippedItems
        : [];

      const skippedDetails = skippedItems
        .slice(0, 5)
        .map((item: any) => {
          const name = item.name || item.productName || 'Product';
          const reason = item.reason || 'Unavailable';

          return `• ${name}: ${reason}`;
        })
        .join('\n');

      let message =
        `${addedCount} item(s) added to your cart successfully.`;

      if (skippedCount > 0) {
        message += `\n\n${skippedCount} item(s) could not be added.`;

        if (skippedDetails) {
          message += `\n\n${skippedDetails}`;
        }

        if (skippedCount > 5) {
          message += '\n• More unavailable items were skipped.';
        }
      }

      // WEB: USE BROWSER CONFIRMATION
      if (Platform.OS === 'web') {
        if (addedCount > 0) {
          const goToCart = window.confirm(
            `Reorder Successful!\n\n${message}\n\nWould you like to go to your cart now?`
          );

          if (goToCart) {
            router.push('/cart');
          }
        } else {
          showMessage(
            'No Items Added',
            skippedCount > 0
              ? message
              : 'No products from this order could be added to your cart.'
          );
        }

        return;
      }

      // ANDROID / IOS: KEEP NATIVE ALERT
      if (addedCount > 0) {
        Alert.alert(
          'Reorder Successful',
          message,
          [
            {
              text: 'Continue Shopping',
              style: 'cancel',
            },
            {
              text: 'Go to Cart',
              onPress: () => router.push('/cart'),
            },
          ]
        );
      } else {
        Alert.alert(
          'No Items Added',
          skippedCount > 0
            ? message
            : 'No products from this order could be added to your cart.'
        );
      }

    } catch (error: any) {
      console.log('Reorder Error:', error);

      showMessage(
        'Reorder Failed',
        error.message || 'Unable to reorder this order. Please try again.'
      );
    } finally {
      setReorderingOrderId(null);
    }
  };

  // APPLY STATUS FILTER
  const applyStatusFilter = (value: string) => {
    setStatusFilter(value);
    setPage(1);

    fetchOrders(1, value, paymentFilter, sortOrder);
  };

  // APPLY PAYMENT FILTER
  const applyPaymentFilter = (value: string) => {
    setPaymentFilter(value);
    setPage(1);

    fetchOrders(1, statusFilter, value, sortOrder);
  };

  // CHANGE SORTING
  const toggleSorting = () => {
    const newSort = sortOrder === 'desc' ? 'asc' : 'desc';

    setSortOrder(newSort);
    setPage(1);

    fetchOrders(1, statusFilter, paymentFilter, newSort);
  };

  // PAGINATION
  const changePage = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) {
      return;
    }

    setPage(newPage);

    fetchOrders(newPage);
  };

  // CANCEL ORDER
  const cancelOrder = (orderId: string) => {
    const performCancellation = async () => {
      try {
        const token = await getToken();

        if (!token) {
          router.replace('/login');
          return;
        }

        const response = await fetch(
          `${API_URL}/api/orders/cancel/${orderId}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
          }
        );

        const data = await parseResponse(response);

        if (!response.ok) {
          throw new Error(
            data.message || 'Unable to cancel order.'
          );
        }

        await fetchOrders();

        showMessage(
          'Success',
          'Your order has been cancelled successfully.'
        );
      } catch (error: any) {
        showMessage(
          'Cancellation Failed',
          error.message || 'Something went wrong.'
        );
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        'Are you sure you want to cancel this order?'
      );

      if (confirmed) {
        performCancellation();
      }

      return;
    }

    Alert.alert(
      'Cancel Order',
      'Are you sure you want to cancel this order?',
      [
        {
          text: 'No',
          style: 'cancel',
        },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: performCancellation,
        },
      ]
    );
  };

  useEffect(() => {
    fetchOrders(1);
  }, []);

  // ORDER STATUS COLOR
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Delivered':
        return '#008000';

      case 'Cancelled':
        return '#E53935';

      case 'Shipped':
        return '#1976D2';

      case 'Confirmed':
        return '#FF9800';

      default:
        return BRAND_COLOR;
    }
  };

  // FILTER BUTTON
  const renderFilter = (
    values: string[],
    selected: string,
    onSelect: (value: string) => void
  ) => {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
      >
        {values.map((value) => (
          <TouchableOpacity
            key={value}
            style={[
              styles.filterButton,
              selected === value && styles.activeFilter,
            ]}
            onPress={() => onSelect(value)}
          >
            <Text
              style={[
                styles.filterText,
                selected === value && styles.activeFilterText,
              ]}
            >
              {value}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  };

  // LOADING SCREEN
  if (loading && orders.length === 0) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />

        <Text style={styles.loadingText}>
          Loading Orders...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.backButton}>‹</Text>
        </TouchableOpacity>

        <Text style={styles.heading}>
          MY ORDERS
        </Text>

        <View style={{ width: 30 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.filterHeading}>
          ORDER STATUS
        </Text>

        {renderFilter(
          STATUS_FILTERS,
          statusFilter,
          applyStatusFilter
        )}

        <Text style={styles.filterHeading}>
          PAYMENT METHOD
        </Text>

        {renderFilter(
          PAYMENT_FILTERS,
          paymentFilter,
          applyPaymentFilter
        )}

        <TouchableOpacity
          style={styles.sortButton}
          onPress={toggleSorting}
        >
          <Text style={styles.sortText}>
            Sort by date: {sortOrder === 'desc'
              ? 'Newest First ↓'
              : 'Oldest First ↑'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.resultText}>
          Showing {orders.length} of {totalOrders} orders
        </Text>

        {loading && (
          <ActivityIndicator
            size="small"
            color={BRAND_COLOR}
            style={{ marginVertical: 10 }}
          />
        )}

        {!loading && orders.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>
              📦
            </Text>

            <Text style={styles.emptyTitle}>
              No Orders Found!
            </Text>

            <Text style={styles.emptyText}>
              Try changing your filters or start shopping.
            </Text>

            <TouchableOpacity
              style={styles.shopButton}
              onPress={() => router.replace('/')}
            >
              <Text style={styles.shopButtonText}>
                START SHOPPING
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          orders.map((order) => (
            <View
              key={order._id}
              style={styles.orderCard}
            >
              <View style={styles.orderHeader}>
                <Text style={styles.orderTitle}>
                  Order Details
                </Text>

                <Text
                  style={[
                    styles.status,
                    {
                      color: getStatusColor(order.orderStatus),
                    },
                  ]}
                >
                  {order.orderStatus}
                </Text>
              </View>

              <Text style={styles.orderId}>
                Order ID: {order._id}
              </Text>

              <Text style={styles.date}>
                Date: {new Date(order.createdAt).toLocaleDateString('en-IN')}
              </Text>

              {order.invoiceNumber && (
                <Text style={styles.date}>
                  Invoice: {order.invoiceNumber}
                </Text>
              )}

              <View style={styles.divider} />

              {order.items.map((item: any, index: number) => (
                <View
                  key={index}
                  style={styles.productRow}
                >
                  <View style={styles.productDetails}>
                    <Text style={styles.productName}>
                      {item.name}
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
                  </View>

                  <Text style={styles.price}>
                    ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                  </Text>
                </View>
              ))}

              <View style={styles.divider} />

              <View style={styles.orderFooter}>
                <View>
                  <Text style={styles.payment}>
                    Payment: {order.paymentMethod}
                  </Text>

                  <Text style={styles.paymentStatus}>
                    Payment Status: {order.paymentStatus}
                  </Text>
                </View>

                <Text style={styles.total}>
                  ₹{Number(order.totalAmount).toLocaleString('en-IN')}
                </Text>
              </View>

              <View style={styles.addressBox}>
                <Text style={styles.addressTitle}>
                  Delivery Address
                </Text>

                <Text style={styles.addressText}>
                  {order.shippingAddress}
                </Text>
              </View>

              <TouchableOpacity
                style={[
                  styles.invoiceButton,
                  downloadingInvoiceId === order._id &&
                    styles.disabledButton,
                ]}
                disabled={downloadingInvoiceId === order._id}
                onPress={() => downloadInvoice(order._id)}
              >
                {downloadingInvoiceId === order._id ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.invoiceButtonText}>
                    📄 DOWNLOAD INVOICE (PDF)
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reorderButton,
                  reorderingOrderId !== null &&
                    styles.disabledButton,
                ]}
                disabled={reorderingOrderId !== null}
                onPress={() => reorderOrder(order._id)}
              >
                {reorderingOrderId === order._id ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.reorderButtonText}>
                    🔄 REORDER
                  </Text>
                )}
              </TouchableOpacity>

              {!['Shipped', 'Delivered', 'Cancelled'].includes(
                order.orderStatus
              ) && (
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => cancelOrder(order._id)}
                >
                  <Text style={styles.cancelButtonText}>
                    CANCEL ORDER
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}

        {totalPages > 1 && (
          <View style={styles.pagination}>
            <TouchableOpacity
              style={[
                styles.pageButton,
                page === 1 && styles.disabledButton,
              ]}
              disabled={page === 1 || loading}
              onPress={() => changePage(page - 1)}
            >
              <Text style={styles.pageButtonText}>
                PREVIOUS
              </Text>
            </TouchableOpacity>

            <Text style={styles.pageNumber}>
              Page {page} of {totalPages}
            </Text>

            <TouchableOpacity
              style={[
                styles.pageButton,
                page === totalPages && styles.disabledButton,
              ]}
              disabled={page === totalPages || loading}
              onPress={() => changePage(page + 1)}
            >
              <Text style={styles.pageButtonText}>
                NEXT
              </Text>
            </TouchableOpacity>
          </View>
        )}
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

    header: {
      height: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: colors.backgroundSelected,
    },

    backButton: {
      fontSize: 35,
      color: colors.text,
    },

    heading: {
      fontSize: 18,
      fontWeight: '900',
      color: colors.text,
    },

    content: {
      padding: 15,
      flexGrow: 1,
    },

    filterHeading: {
      fontSize: 12,
      fontWeight: '900',
      color: colors.text,
      marginTop: 12,
      marginBottom: 8,
    },

    filterScroll: {
      flexGrow: 0,
    },

    filterButton: {
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
      marginRight: 8,
      backgroundColor: colors.card,
    },

    activeFilter: {
      backgroundColor: BRAND_COLOR,
      borderColor: BRAND_COLOR,
    },

    filterText: {
      fontSize: 12,
      color: colors.text,
      fontWeight: '700',
    },

    activeFilterText: {
      color: '#FFFFFF',
    },

    sortButton: {
      padding: 12,
      backgroundColor: colors.backgroundElement,
      borderRadius: 7,
      marginTop: 15,
    },

    sortText: {
      color: colors.text,
      fontWeight: '800',
      textAlign: 'center',
      fontSize: 12,
    },

    resultText: {
      color: colors.secondaryText,
      fontSize: 12,
      marginVertical: 15,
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
      backgroundColor: BRAND_COLOR,
      padding: 15,
      marginTop: 25,
      borderRadius: 6,
    },

    shopButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
    },

    orderCard: {
      backgroundColor: colors.card,
      padding: 16,
      borderRadius: 10,
      marginBottom: 15,
      borderWidth: 1,
      borderColor: colors.backgroundSelected,
    },

    orderHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    orderTitle: {
      fontSize: 17,
      fontWeight: '900',
      color: colors.text,
    },

    status: {
      fontWeight: '900',
      fontSize: 13,
    },

    orderId: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 10,
    },

    date: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 5,
    },

    divider: {
      height: 1,
      backgroundColor: colors.backgroundSelected,
      marginVertical: 13,
    },

    productRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 12,
    },

    productDetails: {
      flex: 1,
    },

    productName: {
      fontWeight: '900',
      color: colors.text,
    },

    productInfo: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 5,
    },

    price: {
      fontWeight: '900',
      color: colors.text,
    },

    orderFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    payment: {
      fontSize: 13,
      fontWeight: 'bold',
      color: colors.text,
    },

    paymentStatus: {
      fontSize: 12,
      color: BRAND_COLOR,
      marginTop: 5,
    },

    total: {
      fontSize: 19,
      fontWeight: '900',
      color: BRAND_COLOR,
    },

    addressBox: {
      backgroundColor: colors.backgroundElement,
      padding: 12,
      marginTop: 15,
      borderRadius: 6,
    },

    addressTitle: {
      fontWeight: '900',
      color: colors.text,
      marginBottom: 6,
    },

    addressText: {
      fontSize: 12,
      color: colors.secondaryText,
      lineHeight: 19,
    },

    invoiceButton: {
      backgroundColor: '#1976D2',
      padding: 13,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 15,
    },

    invoiceButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 12,
    },

    reorderButton: {
      backgroundColor: '#00897B',
      padding: 13,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    reorderButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 13,
    },

    cancelButton: {
      borderWidth: 1,
      borderColor: BRAND_COLOR,
      padding: 12,
      borderRadius: 6,
      alignItems: 'center',
      marginTop: 12,
    },

    cancelButtonText: {
      color: BRAND_COLOR,
      fontWeight: '900',
      fontSize: 13,
    },

    pagination: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 20,
    },

    pageButton: {
      backgroundColor: BRAND_COLOR,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 6,
    },

    disabledButton: {
      opacity: 0.4,
    },

    pageButtonText: {
      color: '#FFFFFF',
      fontWeight: '900',
      fontSize: 11,
    },

    pageNumber: {
      color: colors.text,
      fontWeight: '800',
      fontSize: 12,
    },
  });