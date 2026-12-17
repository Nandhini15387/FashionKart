import { useCallback, useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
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

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();

  const styles = createStyles(theme.colors);

  const [preferences, setPreferences] =
    useState<Preferences>(defaultPreferences);

  const [loading, setLoading] = useState(true);

  const [savingKey, setSavingKey] =
    useState<PreferenceKey | null>(null);

  // FETCH NOTIFICATION PREFERENCES
  const fetchPreferences = useCallback(async () => {
    try {
      setLoading(true);

      const token = await getToken();

      if (!token) {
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

      Alert.alert(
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

      // RESTORE PREVIOUS VALUE IF UPDATE FAILS
      setPreferences((current) => ({
        ...current,
        [key]: previousValue,
      }));

      Alert.alert(
        'Update Failed',
        error instanceof Error
          ? error.message
          : 'Please try again.'
      );
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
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