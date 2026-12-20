import { useRouter } from 'expo-router';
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

import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeMode } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { API_URL, getToken, removeToken } from '../services/api';

type User = {
  id: string;
  name: string;
  email: string;
  mobile: string;
  themePreference?: ThemeMode;
};

const parseResponse = async (response: Response) => {
  const responseText = await response.text();

  let data;

  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(
      `Invalid server response. Check API endpoint. Response: ${responseText.slice(0, 150)}`
    );
  }

  return data;
};

export default function AccountScreen() {
  const router = useRouter();

  const { theme, themeMode, setThemeMode } = useAppTheme();
  const colors = theme.colors;

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const menuItems = [
    { icon: '📦', title: 'My Orders', route: '/orders' },
    { icon: '🛠️', title: 'Admin Orders', route: '/admin-orders' },
    { icon: '❤️', title: 'My Wishlist', route: '/wishlist' },
    { icon: '🛍️', title: 'Shopping Bag', route: '/cart' },
    { icon: '📍', title: 'Saved Addresses', route: '/addresses' },
    { icon: '🔔', title: 'Notification Settings', route: '/notification-settings' },
    { icon: '📩', title: 'Notification History', route: '/notification-history' },
  ];

  const themeOptions: {
    mode: ThemeMode;
    title: string;
    description: string;
    icon: string;
  }[] = [
    {
      mode: 'system',
      title: 'System Default',
      description: 'Follow your device appearance',
      icon: '📱',
    },
    {
      mode: 'light',
      title: 'Light Mode',
      description: 'Use a bright appearance',
      icon: '☀️',
    },
    {
      mode: 'dark',
      title: 'Dark Mode',
      description: 'Use a dark appearance',
      icon: '🌙',
    },
  ];

  const fetchProfile = async () => {
    try {
      setLoading(true);

      const token = await getToken();

      if (!token) {
        setUser(null);
        return;
      }

      const response = await fetch(`${API_URL}/api/auth/profile`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      const data = await parseResponse(response);

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          await removeToken();
          setUser(null);
          return;
        }

        throw new Error(data.message || 'Unable to load profile.');
      }

      if (!data.user) {
        throw new Error('Profile information was not found in the server response.');
      }

      setUser(data.user);

      const savedTheme = data.user?.themePreference;

      if (
        savedTheme === 'system' ||
        savedTheme === 'light' ||
        savedTheme === 'dark'
      ) {
        await setThemeMode(savedTheme);
      }
    } catch (error) {
      console.error('Profile loading error:', error);

      Alert.alert(
        'Connection Error',
        error instanceof Error
          ? error.message
          : 'Unable to load your profile. Please check your connection.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleThemeChange = async (mode: ThemeMode) => {
    try {
      await setThemeMode(mode);
    } catch (error) {
      Alert.alert(
        'Theme Error',
        'Unable to save your theme preference locally. Please try again.'
      );
      return;
    }

    if (user) {
      try {
        const token = await getToken();

        if (!token) {
          return;
        }

        const response = await fetch(`${API_URL}/api/auth/theme`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            themePreference: mode,
          }),
        });

        const data = await parseResponse(response);

        if (!response.ok || !data.success) {
          console.log(
            'Theme synchronization failed:',
            data.message
          );
          return;
        }

        console.log('Theme preference synchronized with MongoDB.');
      } catch (error) {
        console.log('Theme synchronization error:', error);
      }
    }
  };

  const performLogout = async () => {
    try {
      await removeToken();

      setUser(null);

      router.replace('/login');
    } catch (error) {
      console.error('Logout error:', error);

      if (Platform.OS === 'web') {
        window.alert('Unable to logout. Please try again.');
      } else {
        Alert.alert(
          'Logout Error',
          'Unable to logout. Please try again.'
        );
      }
    }
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        'Are you sure you want to logout?'
      );

      if (confirmed) {
        performLogout();
      }

      return;
    }

    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: performLogout,
        },
      ]
    );
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    header: {
      backgroundColor: colors.card,
      padding: 22,
    },

    back: {
      fontSize: 14,
      color: colors.secondaryText,
    },

    title: {
      fontSize: 28,
      fontWeight: '900',
      color: colors.text,
      marginTop: 25,
    },

    subtitle: {
      color: colors.secondaryText,
      marginTop: 6,
      fontSize: 14,
    },

    loadingContainer: {
      alignItems: 'center',
      padding: 40,
    },

    loadingText: {
      color: colors.secondaryText,
      marginTop: 12,
    },

    loginCard: {
      backgroundColor: colors.card,
      margin: 16,
      padding: 20,
      borderRadius: 12,
    },

    welcome: {
      fontSize: 19,
      fontWeight: '800',
      color: colors.text,
    },

    description: {
      fontSize: 13,
      color: colors.secondaryText,
      lineHeight: 20,
      marginTop: 10,
    },

    profileDetails: {
      backgroundColor: colors.backgroundElement,
      padding: 15,
      borderRadius: 8,
      marginTop: 20,
    },

    detailLabel: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.primary,
      marginTop: 8,
    },

    detailValue: {
      fontSize: 14,
      color: colors.text,
      marginTop: 5,
      marginBottom: 8,
    },

    loginButton: {
      backgroundColor: colors.primary,
      padding: 15,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 22,
    },

    loginButtonText: {
      color: '#FFFFFF',
      fontWeight: '800',
    },

    registerButton: {
      borderWidth: 1,
      borderColor: colors.primary,
      padding: 14,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 12,
    },

    registerButtonText: {
      color: colors.primary,
      fontWeight: '800',
    },

    logoutButton: {
      backgroundColor: colors.text,
      padding: 15,
      borderRadius: 7,
      alignItems: 'center',
      marginTop: 22,
    },

    logoutButtonText: {
      color: colors.background,
      fontWeight: '800',
    },

    sectionTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.secondaryText,
      marginHorizontal: 20,
      marginTop: 20,
      marginBottom: 12,
    },

    menuCard: {
      backgroundColor: colors.card,
      marginHorizontal: 16,
      borderRadius: 10,
      paddingHorizontal: 16,
    },

    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 18,
    },

    border: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    menuIcon: {
      fontSize: 21,
      width: 42,
    },

    menuTitle: {
      flex: 1,
      fontSize: 15,
      color: colors.text,
      fontWeight: '600',
    },

    arrow: {
      fontSize: 25,
      color: colors.secondaryText,
    },

    themeCard: {
      backgroundColor: colors.card,
      marginHorizontal: 16,
      borderRadius: 10,
      padding: 16,
    },

    themeOption: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 15,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    themeIcon: {
      fontSize: 23,
      width: 45,
    },

    themeTextContainer: {
      flex: 1,
    },

    themeTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },

    themeDescription: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 4,
    },

    selectedIndicator: {
      color: colors.primary,
      fontSize: 21,
      fontWeight: '900',
    },

    footer: {
      textAlign: 'center',
      color: colors.secondaryText,
      fontSize: 12,
      marginVertical: 35,
    },
  });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.replace('/')}>
            <Text style={styles.back}>← Back to Home</Text>
          </TouchableOpacity>

          <Text style={styles.title}>My Account</Text>

          <Text style={styles.subtitle}>
            Welcome to FashionKart!
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>
              Loading your profile...
            </Text>
          </View>
        ) : user ? (
          <View style={styles.loginCard}>
            <Text style={styles.welcome}>
              Hello, {user.name}! 👋
            </Text>

            <Text style={styles.description}>
              Welcome back to FashionKart. Happy shopping!
            </Text>

            <View style={styles.profileDetails}>
              <Text style={styles.detailLabel}>EMAIL ADDRESS</Text>
              <Text style={styles.detailValue}>{user.email}</Text>

              <Text style={styles.detailLabel}>MOBILE NUMBER</Text>
              <Text style={styles.detailValue}>
                {user.mobile || 'Not provided'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.logoutButton}
              onPress={handleLogout}
            >
              <Text style={styles.logoutButtonText}>
                LOGOUT
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.loginCard}>
            <Text style={styles.welcome}>
              Hello, Fashion Lover! 👋
            </Text>

            <Text style={styles.description}>
              Login or create an account to enjoy your shopping experience.
            </Text>

            <TouchableOpacity
              style={styles.loginButton}
              onPress={() => router.push('/login')}
            >
              <Text style={styles.loginButtonText}>LOGIN</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.registerButton}
              onPress={() => router.push('/register')}
            >
              <Text style={styles.registerButtonText}>
                CREATE AN ACCOUNT
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.sectionTitle}>PERSONALIZATION</Text>

        <View style={styles.themeCard}>
          {themeOptions.map((option, index) => {
            const selected = themeMode === option.mode;

            return (
              <TouchableOpacity
                key={option.mode}
                style={[
                  styles.themeOption,
                  index === themeOptions.length - 1 && {
                    borderBottomWidth: 0,
                  },
                ]}
                onPress={() => handleThemeChange(option.mode)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${option.title}. ${option.description}`}
              >
                <Text style={styles.themeIcon}>
                  {option.icon}
                </Text>

                <View style={styles.themeTextContainer}>
                  <Text style={styles.themeTitle}>
                    {option.title}
                  </Text>

                  <Text style={styles.themeDescription}>
                    {option.description}
                  </Text>
                </View>

                <Text style={styles.selectedIndicator}>
                  {selected ? '✓' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>MY ACTIVITY</Text>

        <View style={styles.menuCard}>
          {menuItems.map((item, index) => (
            <TouchableOpacity
              key={item.title}
              style={[
                styles.menuItem,
                index !== menuItems.length - 1 && styles.border,
              ]}
              onPress={() => router.push(item.route as any)}
            >
              <Text style={styles.menuIcon}>{item.icon}</Text>
              <Text style={styles.menuTitle}>{item.title}</Text>
              <Text style={styles.arrow}>›</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.footer}>
          FashionKart – Style That Defines You
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}