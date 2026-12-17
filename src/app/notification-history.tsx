import { useCallback, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { API_URL, getToken } from '../services/api';

type NotificationItem = {
  _id: string;
  title: string;
  body: string;
  category: string;
  status: string;
  isRead: boolean;
  createdAt: string;
};

const BRAND_COLOR = '#E91E63';

// SAFE JSON RESPONSE PARSER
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

const getIcon = (category: string) => {
  const icons: Record<string, string> = {
    order: '📦',
    payment: '💳',
    shipping: '🚚',
    delivery: '🎉',
    price_drop: '🏷️',
    back_in_stock: '🔔',
    promotion: '🎁',
    abandoned_cart: '🛍️',
    general: '📢',
  };

  return icons[category] || '🔔';
};

export default function NotificationHistoryScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();

  const styles = createStyles(theme.colors);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  // FETCH NOTIFICATION HISTORY
  const fetchNotifications = async () => {
    try {
      const token = await getToken();

      if (!token) {
        setNotifications([]);

        Alert.alert(
          'Login Required',
          'Please log in to view your notifications.',
          [
            {
              text: 'Login',
              onPress: () => router.replace('/login'),
            },
          ]
        );

        return;
      }

      const response = await fetch(
        `${API_URL}/api/notifications/history?page=1&limit=50`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to load notifications.'
        );
      }

      setNotifications(data.notifications || []);
    } catch (error) {
      console.log('Fetch Notifications Error:', error);

      Alert.alert(
        'Error',
        error instanceof Error
          ? error.message
          : 'Unable to load notification history.'
      );
    }
  };

  // REFRESH WHEN SCREEN RECEIVES FOCUS
  useFocusEffect(
    useCallback(() => {
      let active = true;

      const load = async () => {
        setLoading(true);

        await fetchNotifications();

        if (active) {
          setLoading(false);
        }
      };

      load();

      return () => {
        active = false;
      };
    }, [])
  );

  // PULL TO REFRESH
  const onRefresh = async () => {
    setRefreshing(true);

    await fetchNotifications();

    setRefreshing(false);
  };

  // MARK INDIVIDUAL NOTIFICATION AS READ
  const markAsRead = async (id: string) => {
    try {
      const token = await getToken();

      if (!token) {
        return;
      }

      const response = await fetch(
        `${API_URL}/api/notifications/${id}/read`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to update notification.'
        );
      }

      setNotifications((current) =>
        current.map((item) =>
          item._id === id
            ? { ...item, isRead: true }
            : item
        )
      );
    } catch (error) {
      console.log('Mark Notification Read Error:', error);

      Alert.alert(
        'Error',
        error instanceof Error
          ? error.message
          : 'Unable to mark notification as read.'
      );
    }
  };

  // MARK ALL NOTIFICATIONS AS READ
  const markAllAsRead = async () => {
    if (!notifications.some((item) => !item.isRead)) {
      Alert.alert(
        'All Caught Up',
        'There are no unread notifications.'
      );

      return;
    }

    try {
      setMarkingAll(true);

      const token = await getToken();

      if (!token) {
        return;
      }

      const response = await fetch(
        `${API_URL}/api/notifications/read-all`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || 'Unable to update notifications.'
        );
      }

      setNotifications((current) =>
        current.map((item) => ({
          ...item,
          isRead: true,
        }))
      );

      Alert.alert(
        'Success',
        'All notifications marked as read.'
      );
    } catch (error) {
      console.log('Mark All Notifications Read Error:', error);

      Alert.alert(
        'Error',
        error instanceof Error
          ? error.message
          : 'Unable to update notifications.'
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter(
    (item) => !item.isRead
  ).length;

  // NOTIFICATION CARD
  const renderNotification = ({
    item,
  }: {
    item: NotificationItem;
  }) => (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[
        styles.notificationCard,
        !item.isRead && styles.unreadCard,
      ]}
      onPress={() => {
        if (!item.isRead) {
          markAsRead(item._id);
        }
      }}
    >
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>
          {getIcon(item.category)}
        </Text>
      </View>

      <View style={styles.notificationContent}>
        <View style={styles.titleRow}>
          <Text style={styles.notificationTitle}>
            {item.title}
          </Text>

          {!item.isRead && (
            <View style={styles.unreadDot} />
          )}
        </View>

        <Text style={styles.notificationBody}>
          {item.body}
        </Text>

        <Text style={styles.date}>
          {new Date(item.createdAt).toLocaleString()}
        </Text>

        <Text style={styles.status}>
          Status: {item.status}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>
            ← Back
          </Text>
        </TouchableOpacity>

        <Text style={styles.heading}>
          Notifications
        </Text>

        <Text style={styles.subtitle}>
          {unreadCount > 0
            ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}`
            : 'You are all caught up!'}
        </Text>

        <TouchableOpacity
          style={styles.markAllButton}
          onPress={markAllAsRead}
          disabled={markingAll}
        >
          {markingAll ? (
            <ActivityIndicator color={BRAND_COLOR} />
          ) : (
            <Text style={styles.markAllText}>
              Mark All as Read
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color={BRAND_COLOR}
          />

          <Text style={styles.loadingText}>
            Loading notifications...
          </Text>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item._id}
          renderItem={renderNotification}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[BRAND_COLOR]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>
                🔔
              </Text>

              <Text style={styles.emptyTitle}>
                No Notifications Yet
              </Text>

              <Text style={styles.emptyText}>
                Your FashionKart updates will appear here.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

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

    header: {
      backgroundColor: colors.card,
      padding: 20,
    },

    back: {
      fontSize: 15,
      color: colors.secondaryText,
    },

    heading: {
      fontSize: 27,
      fontWeight: '900',
      color: colors.text,
      marginTop: 20,
    },

    subtitle: {
      fontSize: 13,
      color: colors.secondaryText,
      marginTop: 7,
    },

    markAllButton: {
      alignSelf: 'flex-end',
      marginTop: 15,
    },

    markAllText: {
      color: BRAND_COLOR,
      fontSize: 13,
      fontWeight: '800',
    },

    listContent: {
      padding: 15,
      flexGrow: 1,
    },

    notificationCard: {
      flexDirection: 'row',
      backgroundColor: colors.card,
      borderRadius: 12,
      padding: 15,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.backgroundElement,
    },

    unreadCard: {
      backgroundColor: colors.backgroundElement,
      borderColor: BRAND_COLOR,
    },

    iconContainer: {
      width: 43,
      height: 43,
      borderRadius: 22,
      backgroundColor: colors.backgroundElement,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12,
    },

    icon: {
      fontSize: 21,
    },

    notificationContent: {
      flex: 1,
    },

    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    notificationTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: '800',
      color: colors.text,
    },

    unreadDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: BRAND_COLOR,
      marginLeft: 8,
    },

    notificationBody: {
      fontSize: 12,
      color: colors.secondaryText,
      lineHeight: 19,
      marginTop: 6,
    },

    date: {
      fontSize: 10,
      color: colors.secondaryText,
      marginTop: 9,
    },

    status: {
      fontSize: 10,
      color: BRAND_COLOR,
      marginTop: 5,
      fontWeight: '700',
      textTransform: 'capitalize',
    },

    center: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },

    loadingText: {
      color: colors.secondaryText,
      marginTop: 12,
    },

    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 30,
    },

    emptyIcon: {
      fontSize: 55,
    },

    emptyTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
      marginTop: 15,
    },

    emptyText: {
      fontSize: 13,
      color: colors.secondaryText,
      textAlign: 'center',
      marginTop: 8,
    },
  });