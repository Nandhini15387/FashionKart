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

import { useAppTheme } from '@/context/ThemeContext';
import { API_URL, getToken } from '../services/api';

const BRAND_COLOR = '#E91E63';

const parseResponse = async (response: Response) => {
const responseText = await response.text();

let data: any;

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

export default function AdminOrdersScreen() {
const router = useRouter();
const { theme } = useAppTheme();

const styles = createStyles(theme.colors);

const [orders, setOrders] = useState<any[]>([]);
const [loading, setLoading] = useState(true);
const [updating, setUpdating] = useState('');

// Cross-platform alert messages
const showMessage = (title: string, message: string) => {
if (Platform.OS === 'web') {
window.alert(`${title}\n\n${message}`);
} else {
Alert.alert(title, message);
}
};

// Fetch all customer orders
const fetchOrders = async () => {
try {
const token = await getToken();


  if (!token) {
    router.replace('/login');
    return;
  }

  const response = await fetch(`${API_URL}/api/admin/orders`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await parseResponse(response);

  setOrders(data.orders || []);
} catch (error: any) {
  showMessage(
    'Error',
    error.message || 'Unable to load orders.'
  );
} finally {
  setLoading(false);
}


};

// Update order delivery status
const updateOrderStatus = async (
orderId: string,
status: string
) => {
try {
setUpdating(orderId);

  const token = await getToken();

  if (!token) {
    router.replace('/login');
    return;
  }

  const response = await fetch(
    `${API_URL}/api/admin/orders/status/${orderId}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        orderStatus: status,
      }),
    }
  );

  await parseResponse(response);

  setOrders((previousOrders) =>
    previousOrders.map((order) =>
      order._id === orderId
        ? { ...order, orderStatus: status }
        : order
    )
  );

  showMessage(
    'Success',
    `Order updated to ${status}.`
  );
} catch (error: any) {
  showMessage(
    'Update Failed',
    error.message || 'Something went wrong.'
  );
} finally {
  setUpdating('');
}


};

// Update payment status
const updatePaymentStatus = async (
orderId: string,
paymentStatus: string
) => {
try {
setUpdating(orderId);


  const token = await getToken();

  if (!token) {
    router.replace('/login');
    return;
  }

  const response = await fetch(
    `${API_URL}/api/admin/orders/payment/${orderId}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        paymentStatus,
      }),
    }
  );

  const data = await parseResponse(response);

  setOrders((previousOrders) =>
    previousOrders.map((order) =>
      order._id === orderId
        ? {
            ...order,
            paymentStatus:
              data.order?.paymentStatus || paymentStatus,
          }
        : order
    )
  );

  showMessage(
    'Payment Updated',
    `Payment status changed to ${paymentStatus}. A notification has been requested for the customer.`
  );
} catch (error: any) {
  showMessage(
    'Payment Update Failed',
    error.message || 'Something went wrong.'
  );
} finally {
  setUpdating('');
}


};

// Cross-platform order status confirmation
const confirmStatusChange = (
orderId: string,
status: string
) => {
const message = `Change order status to ${status}?`;


if (Platform.OS === 'web') {
  if (window.confirm(message)) {
    updateOrderStatus(orderId, status);
  }

  return;
}

Alert.alert(
  'Update Order',
  message,
  [
    {
      text: 'Cancel',
      style: 'cancel',
    },
    {
      text: 'Confirm',
      onPress: () => updateOrderStatus(orderId, status),
    },
  ]
);


};

// Cross-platform payment confirmation
const confirmPaymentChange = (orderId: string) => {
const message =
'Have you actually received the COD payment? Only mark this order as Paid after receiving the money.';


if (Platform.OS === 'web') {
  if (window.confirm(message)) {
    updatePaymentStatus(orderId, 'Paid');
  }

  return;
}

Alert.alert(
  'Confirm Payment',
  message,
  [
    {
      text: 'Cancel',
      style: 'cancel',
    },
    {
      text: 'Confirm Payment',
      onPress: () => updatePaymentStatus(orderId, 'Paid'),
    },
  ]
);

};

useEffect(() => {
fetchOrders();
}, []);

// Order status colors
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

if (loading) {
return (
<SafeAreaView style={styles.center}>
<ActivityIndicator        size="large"        color={BRAND_COLOR}      />

    <Text style={styles.loadingText}>
      Loading Customer Orders...
    </Text>
  </SafeAreaView>
);


}

return (
<SafeAreaView style={styles.container}>
{/* Header */}
<View style={styles.header}>
<TouchableOpacity onPress={() => router.back()}>
<Text style={styles.backButton}>‹</Text>
</TouchableOpacity>

    <Text style={styles.heading}>
      ADMIN ORDERS
    </Text>

    <TouchableOpacity onPress={fetchOrders}>
      <Text style={styles.refresh}>↻</Text>
    </TouchableOpacity>
  </View>

  <ScrollView contentContainerStyle={styles.content}>
    {/* Order Summary */}
    <View style={styles.summaryCard}>
      <Text style={styles.summaryTitle}>
        Total Customer Orders
      </Text>

      <Text style={styles.summaryNumber}>
        {orders.length}
      </Text>
    </View>

    {orders.length === 0 ? (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>📦</Text>

        <Text style={styles.emptyTitle}>
          No Customer Orders
        </Text>
      </View>
    ) : (
      orders.map((order) => (
        <View
          key={order._id}
          style={styles.orderCard}
        >
          {/* Order Header */}
          <View style={styles.orderHeader}>
            <Text style={styles.orderTitle}>
              Customer Order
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

          <View style={styles.divider} />

          {/* Customer Details */}
          <Text style={styles.sectionTitle}>
            Customer Details
          </Text>

          <Text style={styles.info}>
            Name: {order.user?.name || 'Unavailable'}
          </Text>

          <Text style={styles.info}>
            Email: {order.user?.email || 'Unavailable'}
          </Text>

          <Text style={styles.info}>
            Mobile: {order.user?.mobile || 'Unavailable'}
          </Text>

          <View style={styles.divider} />

          {/* Ordered Products */}
          <Text style={styles.sectionTitle}>
            Ordered Products
          </Text>

          {order.items.map((item: any, index: number) => (
            <View
              key={index}
              style={styles.productRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.productName}>
                  {item.name}
                </Text>

                <Text style={styles.info}>
                  Size: {item.size}
                </Text>

                <Text style={styles.info}>
                  Quantity: {item.quantity}
                </Text>
              </View>

              <Text style={styles.price}>
                ₹{item.price * item.quantity}
              </Text>
            </View>
          ))}

          <View style={styles.divider} />

          {/* Payment Details */}
          <Text style={styles.sectionTitle}>
            Payment Details
          </Text>

          <Text style={styles.info}>
            Method: {order.paymentMethod}
          </Text>

          <Text style={styles.info}>
            Payment Status: {order.paymentStatus}
          </Text>

          <Text style={styles.total}>
            Total: ₹{order.totalAmount}
          </Text>

          {/* Mark Payment as Paid */}
          {order.paymentStatus === 'Pending' &&
            order.orderStatus !== 'Cancelled' && (
              <TouchableOpacity
                style={[
                  styles.statusButton,
                  styles.paymentButton,
                  updating === order._id &&
                    styles.disabledButton,
                ]}
                disabled={updating === order._id}
                onPress={() =>
                  confirmPaymentChange(order._id)
                }
              >
                <Text style={styles.buttonText}>
                  MARK PAYMENT AS PAID
                </Text>
              </TouchableOpacity>
            )}

          <View style={styles.divider} />

          {/* Delivery Address */}
          <Text style={styles.sectionTitle}>
            Delivery Address
          </Text>

          <Text style={styles.info}>
            {order.shippingAddress}
          </Text>

          {/* Update Order Status */}
          {order.orderStatus !== 'Cancelled' &&
            order.orderStatus !== 'Delivered' && (
              <View style={styles.statusSection}>
                <Text style={styles.sectionTitle}>
                  Update Order Status
                </Text>

                {/* Confirm Order */}
                {order.orderStatus === 'Placed' && (
                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      updating === order._id &&
                        styles.disabledButton,
                    ]}
                    disabled={updating === order._id}
                    onPress={() =>
                      confirmStatusChange(
                        order._id,
                        'Confirmed'
                      )
                    }
                  >
                    <Text style={styles.buttonText}>
                      CONFIRM ORDER
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Mark as Shipped */}
                {order.orderStatus === 'Confirmed' && (
                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      updating === order._id &&
                        styles.disabledButton,
                    ]}
                    disabled={updating === order._id}
                    onPress={() =>
                      confirmStatusChange(
                        order._id,
                        'Shipped'
                      )
                    }
                  >
                    <Text style={styles.buttonText}>
                      MARK AS SHIPPED
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Mark as Delivered */}
                {order.orderStatus === 'Shipped' && (
                  <TouchableOpacity
                    style={[
                      styles.statusButton,
                      updating === order._id &&
                        styles.disabledButton,
                    ]}
                    disabled={updating === order._id}
                    onPress={() =>
                      confirmStatusChange(
                        order._id,
                        'Delivered'
                      )
                    }
                  >
                    <Text style={styles.buttonText}>
                      MARK AS DELIVERED
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

          {/* Updating Indicator */}
          {updating === order._id && (
            <ActivityIndicator
              color={BRAND_COLOR}
              style={{ marginTop: 10 }}
            />
          )}
        </View>
      ))
    )}
  </ScrollView>
</SafeAreaView>

);
}

// Styles
const createStyles = (colors: {
background: string;
backgroundElement: string;
card: string;
text: string;
secondaryText: string;
}) =>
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
  backgroundColor: colors.card,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingHorizontal: 18,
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

refresh: {
  fontSize: 28,
  color: BRAND_COLOR,
},

content: {
  padding: 15,
},

summaryCard: {
  backgroundColor: colors.card,
  padding: 20,
  borderRadius: 10,
  marginBottom: 15,
},

summaryTitle: {
  color: colors.secondaryText,
  fontSize: 14,
},

summaryNumber: {
  fontSize: 32,
  fontWeight: '900',
  color: BRAND_COLOR,
  marginTop: 8,
},

emptyContainer: {
  alignItems: 'center',
  paddingVertical: 80,
},

emptyIcon: {
  fontSize: 60,
},

emptyTitle: {
  fontSize: 19,
  fontWeight: '900',
  marginTop: 15,
  color: colors.text,
},

orderCard: {
  backgroundColor: colors.card,
  padding: 16,
  borderRadius: 10,
  marginBottom: 15,
  borderWidth: 1,
  borderColor: colors.backgroundElement,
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
  fontSize: 10,
  color: colors.secondaryText,
  marginTop: 10,
},

divider: {
  height: 1,
  backgroundColor: colors.backgroundElement,
  marginVertical: 13,
},

sectionTitle: {
  fontSize: 14,
  fontWeight: '900',
  color: colors.text,
  marginBottom: 10,
},

info: {
  fontSize: 12,
  color: colors.secondaryText,
  marginBottom: 6,
},

productRow: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  marginBottom: 12,
},

productName: {
  fontWeight: '900',
  color: colors.text,
},

price: {
  fontWeight: '900',
  color: colors.text,
},

total: {
  fontSize: 19,
  fontWeight: '900',
  color: BRAND_COLOR,
  marginTop: 12,
},

statusSection: {
  marginTop: 18,
},

statusButton: {
  backgroundColor: BRAND_COLOR,
  padding: 14,
  borderRadius: 6,
  alignItems: 'center',
  marginTop: 8,
},

paymentButton: {
  backgroundColor: '#008000',
},

disabledButton: {
  opacity: 0.5,
},

buttonText: {
  color: '#FFFFFF',
  fontWeight: '900',
},


});
