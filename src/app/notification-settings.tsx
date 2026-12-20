import { useCallback, useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { API_URL, getToken } from '../services/api';

type PreferenceKey =
  | 'order'
  | 'payment'
  | 'shipping'
  | 'delivery'
  | 'price_drop'
  | 'back_in_stock'
  | 'promotion'
  | 'abandoned_cart';

type Preferences = Record<PreferenceKey, boolean>;

type BrowserPermission = 'unsupported' | 'default' | 'granted' | 'denied';

const BRAND_COLOR = '#E91E63';

const defaultPreferences: Preferences = {
  order: true,
  payment: true,
  shipping: true,
  delivery: true,
  price_drop: true,
  back_in_stock: true,
  promotion: true,
  abandoned_cart: true,
};

const notificationOptions: {
  key: PreferenceKey;
  icon: string;
  title: string;
  description: string;
}[] = [
  {
    key: 'order',
    icon: '📦',
    title: 'Order Confirmations',
    description: 'Receive updates when your orders are placed.',
  },
  {
    key: 'payment',
    icon: '💳',
    title: 'Payment Updates',
    description: 'Get notifications about payment status.',
  },
  {
    key: 'shipping',
    icon: '🚚',
    title: 'Shipping Updates',
    description: 'Know when your orders are shipped.',
  },
  {
    key: 'delivery',
    icon: '🎉',
    title: 'Delivery Updates',
    description: 'Get notified when your orders are delivered.',
  },
  {
    key: 'price_drop',
    icon: '🏷️',
    title: 'Wishlist Price Drops',
    description: 'Know when wishlist products become cheaper.',
  },
  {
    key: 'back_in_stock',
    icon: '🔔',
    title: 'Back in Stock Alerts',
    description: 'Get notified when unavailable products return.',
  },
  {
    key: 'promotion',
    icon: '🎁',
    title: 'Promotional Offers',
    description: 'Receive special offers and fashion deals.',
  },
  {
    key: 'abandoned_cart',
    icon: '🛍️',
    title: 'Shopping Cart Reminders',
    description: 'Get reminders about products left in your cart.',
  },
];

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

// CONVERT VAPID PUBLIC KEY FOR CHROME PUSH
const urlBase64ToUint8Array = (base64String: string): Uint8Array => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);

  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);

  const outputArray = new Uint8Array(rawData.length);

  for (let index = 0; index < rawData.length; index += 1) {
    outputArray[index] = rawData.charCodeAt(index);
  }

  return outputArray;
};

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();

  const styles = createStyles(theme.colors);

  const [preferences, setPreferences] =
    useState<Preferences>(defaultPreferences);

  const [loading, setLoading] = useState(true);

  const [savingKey, setSavingKey] =
    useState<PreferenceKey | null>(null);

  // CHROME WEB PUSH STATES
  const [browserPermission, setBrowserPermission] =
    useState<BrowserPermission>('unsupported');

  const [browserSubscribed, setBrowserSubscribed] = useState(false);

  const [browserLoading, setBrowserLoading] = useState(false);

  // CROSS-PLATFORM MESSAGE
  const showMessage = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // CHECK BROWSER NOTIFICATION SUPPORT
  const checkBrowserNotificationStatus = useCallback(async () => {
    if (Platform.OS !== 'web') {
      return;
    }

    if (
      !window.isSecureContext ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setBrowserPermission('unsupported');
      setBrowserSubscribed(false);
      return;
    }

    setBrowserPermission(Notification.permission);

    try {
      const registration =
        await navigator.serviceWorker.getRegistration('/sw.js');

      if (registration) {
        const subscription =
          await registration.pushManager.getSubscription();

        setBrowserSubscribed(!!subscription);
      } else {
        setBrowserSubscribed(false);
      }
    } catch (error) {
      console.log('Browser notification status error:', error);
      setBrowserSubscribed(false);
    }
  }, []);

  useEffect(() => {
    checkBrowserNotificationStatus();
  }, [checkBrowserNotificationStatus]);

  // ENABLE CHROME BROWSER NOTIFICATIONS
  const enableBrowserNotifications = async () => {
    if (Platform.OS !== 'web' || browserLoading) {
      return;
    }

    try {
      setBrowserLoading(true);

      if (
        !window.isSecureContext ||
        !('Notification' in window) ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        throw new Error(
          'Your browser does not support Web Push notifications, or the website is not using a secure connection.'
        );
      }

      const token = await getToken();

      if (!token) {
        throw new Error('Please log in again to enable notifications.');
      }

      let permission = Notification.permission;

      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }

      setBrowserPermission(permission);

      if (permission !== 'granted') {
        throw new Error(
          permission === 'denied'
            ? 'Notifications are blocked in Chrome. Allow notifications for FashionKart in Chrome site settings, then try again.'
            : 'Notification permission was not granted.'
        );
      }

      // REGISTER SERVICE WORKER
      const registration =
        await navigator.serviceWorker.register('/sw.js');

      await navigator.serviceWorker.ready;

      // GET VAPID PUBLIC KEY FROM BACKEND
      const keyResponse = await fetch(
        `${API_URL}/api/notifications/web-push/public-key`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const keyData = await parseResponse(keyResponse);

      if (!keyResponse.ok || !keyData.success || !keyData.publicKey) {
        throw new Error(
          keyData.message || 'Unable to retrieve the browser notification key.'
        );
      }

      // CREATE OR REUSE BROWSER SUBSCRIPTION
      let subscription =
        await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(
            keyData.publicKey
          ) as BufferSource,
        });
      }

      // SAVE SUBSCRIPTION IN BACKEND
      const subscribeResponse = await fetch(
        `${API_URL}/api/notifications/web-push/subscribe`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          body: JSON.stringify(subscription.toJSON()),
        }
      );

      const subscribeData = await parseResponse(subscribeResponse);

      if (!subscribeResponse.ok || !subscribeData.success) {
        throw new Error(
          subscribeData.message ||
            'Unable to save your browser notification subscription.'
        );
      }

      setBrowserPermission('granted');
      setBrowserSubscribed(true);

      showMessage(
        'Notifications Enabled!',
        'FashionKart browser notifications are now enabled. You can receive order updates and other alerts in Chrome.'
      );
    } catch (error) {
      console.log('Enable Browser Notifications Error:', error);

      showMessage(
        'Notification Setup Failed',
        error instanceof Error
          ? error.message
          : 'Unable to enable browser notifications. Please try again.'
      );

      await checkBrowserNotificationStatus();
    } finally {
      setBrowserLoading(false);
    }
  };

  // DISABLE CHROME BROWSER NOTIFICATIONS
  const disableBrowserNotifications = async () => {
    if (Platform.OS !== 'web' || browserLoading) {
      return;
    }

    const confirmed = window.confirm(
      'Are you sure you want to disable FashionKart browser notifications on this device?'
    );

    if (!confirmed) {
      return;
    }

    try {
      setBrowserLoading(true);

      const token = await getToken();

      if (!token) {
        throw new Error('Please log in again.');
      }

      const registration =
        await navigator.serviceWorker.getRegistration('/sw.js');

      const subscription =
        registration
          ? await registration.pushManager.getSubscription()
          : null;

      if (subscription) {
        const response = await fetch(
          `${API_URL}/api/notifications/web-push/unsubscribe`,
          {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
            body: JSON.stringify({
              endpoint: subscription.endpoint,
            }),
          }
        );

        const data = await parseResponse(response);

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || 'Unable to disable browser notifications.'
          );
        }

        await subscription.unsubscribe();
      }

      setBrowserSubscribed(false);

      showMessage(
        'Notifications Disabled',
        'FashionKart browser notifications have been disabled on this device.'
      );
    } catch (error) {
      console.log('Disable Browser Notifications Error:', error);

      showMessage(
        'Unable to Disable',
        error instanceof Error
          ? error.message
          : 'Please try again.'
      );
    } finally {
      setBrowserLoading(false);
      await checkBrowserNotificationStatus();
    }
  };

  // FETCH NOTIFICATION PREFERENCES
  const fetchPreferences = useCallback(async () => {
    try {
      setLoading(true);

      const token = await getToken();

      if (!token) {
        if (Platform.OS === 'web') {
          window.alert(
            'Login Required\n\nPlease log in to manage your notification settings.'
          );

          router.replace('/login');
        } else {
          Alert.alert(
            'Login Required',
            'Please log in to manage your notification settings.',
            [
              {
                text: 'Login',
                onPress: () => router.replace('/login'),
              },
            ]
          );
        }

        return;
      }

      const response = await fetch(
        `${API_URL}/api/notifications/preferences`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message ||
            'Unable to load notification preferences.'
        );
      }

      setPreferences({
        ...defaultPreferences,
        ...data.preferences,
      });
    } catch (error) {
      console.log('Fetch Notification Preferences Error:', error);

      showMessage(
        'Error',
        error instanceof Error
          ? error.message
          : 'Unable to load notification settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchPreferences();
  }, [fetchPreferences]);

  // UPDATE INDIVIDUAL NOTIFICATION PREFERENCE
  const updatePreference = async (
    key: PreferenceKey,
    value: boolean
  ) => {
    if (savingKey) {
      return;
    }

    const previousValue = preferences[key];

    setPreferences((current) => ({
      ...current,
      [key]: value,
    }));

    try {
      setSavingKey(key);

      const token = await getToken();

      if (!token) {
        throw new Error('Please log in again.');
      }

      const response = await fetch(
        `${API_URL}/api/notifications/preferences`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            [key]: value,
          }),
        }
      );

      const data = await parseResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message ||
            'Unable to update notification preference.'
        );
      }

      setPreferences({
        ...defaultPreferences,
        ...data.preferences,
      });
    } catch (error) {
      console.log('Update Notification Preference Error:', error);

      setPreferences((current) => ({
        ...current,
        [key]: previousValue,
      }));

      showMessage(
        'Update Failed',
        error instanceof Error
          ? error.message
          : 'Please try again.'
      );
    } finally {
      setSavingKey(null);
    }
  };

  const goBackSafely = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={goBackSafely}>
          <Text style={styles.backButton}>← Back</Text>
        </TouchableOpacity>

        <Text style={styles.heading}>
          Notification Settings
        </Text>

        <Text style={styles.subtitle}>
          Choose which FashionKart notifications you want to receive.
        </Text>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator
            size="large"
            color={BRAND_COLOR}
          />

          <Text style={styles.loadingText}>
            Loading your preferences...
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* INFORMATION CARD */}
          <View style={styles.infoCard}>
            <Text style={styles.infoIcon}>🔔</Text>

            <View style={{ flex: 1 }}>
              <Text style={styles.infoTitle}>
                Stay Updated!
              </Text>

              <Text style={styles.infoDescription}>
                Manage the notifications you receive from FashionKart.
                Your choices are saved automatically.
              </Text>
            </View>
          </View>

          {/* CHROME BROWSER NOTIFICATIONS */}
          {Platform.OS === 'web' && (
            <View style={styles.browserCard}>
              <Text style={styles.browserIcon}>🌐</Text>

              <Text style={styles.browserTitle}>
                Chrome Browser Notifications
              </Text>

              <Text style={styles.browserDescription}>
                Receive FashionKart alerts on your laptop, even when
                the website is not currently open.
              </Text>

              <View style={styles.browserStatus}>
                <Text style={styles.browserStatusLabel}>
                  Permission:
                </Text>

                <Text
                  style={[
                    styles.browserStatusValue,
                    browserPermission === 'granted' &&
                      styles.enabledText,
                    browserPermission === 'denied' &&
                      styles.disabledText,
                  ]}
                >
                  {browserPermission === 'granted'
                    ? 'Allowed'
                    : browserPermission === 'denied'
                      ? 'Blocked'
                      : browserPermission === 'default'
                        ? 'Not requested'
                        : 'Not supported'}
                </Text>
              </View>

              <View style={styles.browserStatus}>
                <Text style={styles.browserStatusLabel}>
                  Subscription:
                </Text>

                <Text
                  style={[
                    styles.browserStatusValue,
                    browserSubscribed
                      ? styles.enabledText
                      : styles.disabledText,
                  ]}
                >
                  {browserSubscribed ? 'Active' : 'Inactive'}
                </Text>
              </View>

              {browserSubscribed ? (
                <TouchableOpacity
                  style={styles.disableBrowserButton}
                  onPress={disableBrowserNotifications}
                  disabled={browserLoading}
                >
                  {browserLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.browserButtonText}>
                      Disable Browser Notifications
                    </Text>
                  )}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.enableBrowserButton}
                  onPress={enableBrowserNotifications}
                  disabled={browserLoading}
                >
                  {browserLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.browserButtonText}>
                      Enable Browser Notifications
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              <Text style={styles.browserNote}>
                You can enable or disable browser notifications
                whenever you want.
              </Text>
            </View>
          )}

          <Text style={styles.sectionTitle}>
            NOTIFICATION CATEGORIES
          </Text>

          {/* NOTIFICATION OPTIONS */}
          <View style={styles.settingsCard}>
            {notificationOptions.map((option, index) => (
              <View
                key={option.key}
                style={[
                  styles.option,
                  index !== notificationOptions.length - 1 &&
                    styles.border,
                ]}
              >
                <Text style={styles.optionIcon}>
                  {option.icon}
                </Text>

                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>
                    {option.title}
                  </Text>

                  <Text style={styles.optionDescription}>
                    {option.description}
                  </Text>
                </View>

                <View style={styles.switchContainer}>
                  {savingKey === option.key ? (
                    <ActivityIndicator
                      size="small"
                      color={BRAND_COLOR}
                    />
                  ) : (
                    <Switch
                      value={preferences[option.key]}
                      onValueChange={(value) =>
                        updatePreference(option.key, value)
                      }
                      trackColor={{
                        false: theme.colors.backgroundElement,
                        true: '#F3A4C0',
                      }}
                      thumbColor={
                        preferences[option.key]
                          ? BRAND_COLOR
                          : '#F4F3F4'
                      }
                    />
                  )}
                </View>
              </View>
            ))}
          </View>

          <Text style={styles.footer}>
            You can change these preferences anytime from your account.
          </Text>
        </ScrollView>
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

    backButton: {
      color: colors.secondaryText,
      fontSize: 15,
      fontWeight: '600',
    },

    heading: {
      fontSize: 25,
      fontWeight: '900',
      color: colors.text,
      marginTop: 22,
    },

    subtitle: {
      fontSize: 13,
      color: colors.secondaryText,
      marginTop: 8,
      lineHeight: 20,
    },

    scrollContent: {
      padding: 16,
      paddingBottom: 35,
    },

    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
    },

    loadingText: {
      color: colors.secondaryText,
      marginTop: 12,
    },

    infoCard: {
      backgroundColor: colors.backgroundElement,
      padding: 17,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
    },

    infoIcon: {
      fontSize: 30,
      marginRight: 13,
    },

    infoTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.text,
    },

    infoDescription: {
      fontSize: 12,
      color: colors.secondaryText,
      lineHeight: 19,
      marginTop: 5,
    },

    browserCard: {
      backgroundColor: colors.card,
      borderRadius: 14,
      padding: 18,
      marginTop: 20,
      borderWidth: 1,
      borderColor: colors.backgroundElement,
    },

    browserIcon: {
      fontSize: 30,
      marginBottom: 8,
    },

    browserTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.text,
    },

    browserDescription: {
      fontSize: 12,
      color: colors.secondaryText,
      lineHeight: 19,
      marginTop: 7,
    },

    browserStatus: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 13,
    },

    browserStatusLabel: {
      fontSize: 13,
      color: colors.secondaryText,
    },

    browserStatusValue: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },

    enabledText: {
      color: '#159447',
    },

    disabledText: {
      color: '#D64545',
    },

    enableBrowserButton: {
      backgroundColor: BRAND_COLOR,
      padding: 13,
      borderRadius: 9,
      alignItems: 'center',
      marginTop: 20,
    },

    disableBrowserButton: {
      backgroundColor: '#D64545',
      padding: 13,
      borderRadius: 9,
      alignItems: 'center',
      marginTop: 20,
    },

    browserButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },

    browserNote: {
      color: colors.secondaryText,
      fontSize: 11,
      textAlign: 'center',
      marginTop: 12,
      lineHeight: 17,
    },

    sectionTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.secondaryText,
      marginTop: 25,
      marginBottom: 12,
    },

    settingsCard: {
      backgroundColor: colors.card,
      borderRadius: 12,
      paddingHorizontal: 14,
    },

    option: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 17,
    },

    border: {
      borderBottomWidth: 1,
      borderBottomColor: colors.backgroundElement,
    },

    optionIcon: {
      fontSize: 24,
      width: 42,
    },

    optionContent: {
      flex: 1,
      paddingRight: 8,
    },

    optionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },

    optionDescription: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 5,
      lineHeight: 16,
    },

    switchContainer: {
      width: 48,
      alignItems: 'center',
    },

    footer: {
      textAlign: 'center',
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 25,
      lineHeight: 18,
    },
  });