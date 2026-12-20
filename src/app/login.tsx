import { useRouter } from 'expo-router';
import { useState } from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import * as Device from 'expo-device';

import { API_URL, saveToken } from '../services/api';

import { registerForPushNotificationsAsync } from '../services/notifications';

import type { ThemeMode } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

const RECENTLY_VIEWED_KEY = 'fashionkart_recently_viewed';
const BROWSING_HISTORY_KEY = 'fashionkart_browsing_history';

// Cross-platform message handler.
const showMessage = (
  title: string,
  message: string,
  onContinue?: () => void
) => {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
    onContinue?.();
  } else {
    Alert.alert(title, message, [
      {
        text: 'OK',
        onPress: onContinue,
      },
    ]);
  }
};

// Safely parse server responses.
const parseResponse = async (response: Response) => {
  const responseText = await response.text();

  try {
    return JSON.parse(responseText);
  } catch {
    throw new Error(
      `Invalid server response: ${responseText.slice(0, 150)}`
    );
  }
};

// Synchronize the user's saved theme preference from MongoDB.
const syncThemePreference = async (
  token: string,
  setThemeMode: (mode: ThemeMode) => Promise<void>
) => {
  try {
    const response = await fetch(`${API_URL}/api/auth/profile`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const data = await parseResponse(response);

    if (!response.ok || !data.success) {
      console.log('Theme preference retrieval failed:', data.message);
      return;
    }

    const savedTheme = data.user?.themePreference;

    if (
      savedTheme === 'system' ||
      savedTheme === 'light' ||
      savedTheme === 'dark'
    ) {
      await setThemeMode(savedTheme);
      console.log('Theme preference synchronized successfully.');
    }
  } catch (error) {
    console.log('Theme synchronization error:', error);
  }
};

// Synchronize anonymous Recently Viewed products.
const syncRecentlyViewed = async (token: string) => {
  try {
    const storedHistory = await AsyncStorage.getItem(
      RECENTLY_VIEWED_KEY
    );

    const guestHistory = storedHistory
      ? JSON.parse(storedHistory)
      : [];

    if (!Array.isArray(guestHistory) || guestHistory.length === 0) {
      return;
    }

    const products = guestHistory
      .filter((item: any) => item?.productId)
      .map((item: any) => ({
        productId: item.productId,
        viewedAt: item.viewedAt,
      }));

    if (products.length === 0) {
      return;
    }

    const response = await fetch(
      `${API_URL}/api/recently-viewed/sync`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ products }),
      }
    );

    const data = await parseResponse(response);

    if (response.ok && data.success) {
      const updatedHistory = (data.products || []).map(
        (product: any) => ({
          productId: product._id,
          viewedAt: product.viewedAt,
          product,
        })
      );

      await AsyncStorage.setItem(
        RECENTLY_VIEWED_KEY,
        JSON.stringify(updatedHistory)
      );

      console.log('Recently Viewed history synchronized.');
    } else {
      console.log('Recently Viewed sync failed:', data.message);
    }
  } catch (error) {
    console.log('Recently Viewed sync error:', error);
  }
};

// Synchronize anonymous Browsing History.
const syncBrowsingHistory = async (token: string) => {
  try {
    const storedHistory = await AsyncStorage.getItem(
      BROWSING_HISTORY_KEY
    );

    const guestHistory = storedHistory
      ? JSON.parse(storedHistory)
      : [];

    const products = Array.isArray(guestHistory)
      ? guestHistory
          .filter((item: any) => item?.productId)
          .map((item: any) => ({
            productId: item.productId,
            viewedAt: item.viewedAt,
          }))
      : [];

    const response = await fetch(
      `${API_URL}/api/browsing-history/sync`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ products }),
      }
    );

    const data = await parseResponse(response);

    if (response.ok && data.success) {
      const updatedHistory = (data.history || []).map(
        (record: any) => ({
          productId: record.product?._id,
          viewedAt: record.viewedAt,
          product: record.product,
        })
      );

      await AsyncStorage.setItem(
        BROWSING_HISTORY_KEY,
        JSON.stringify(
          updatedHistory.filter((item: any) => item.productId)
        )
      );

      console.log('Browsing History synchronized successfully.');
    } else {
      console.log('Browsing History sync failed:', data.message);
    }
  } catch (error) {
    console.log('Browsing History sync error:', error);
  }
};

// Register the logged-in device for push notifications.
const registerDeviceForNotifications = async (token: string) => {
  try {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      return;
    }

    const pushToken = await registerForPushNotificationsAsync();

    if (!pushToken) {
      return;
    }

    const response = await fetch(
      `${API_URL}/api/notifications/register-device`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          expoPushToken: pushToken,
          platform: Platform.OS,
          deviceName:
            Device.deviceName || Device.modelName || 'Mobile Device',
        }),
      }
    );

    const data = await parseResponse(response);

    if (response.ok && data.success) {
      console.log('Push notification device registered successfully.');
    } else {
      console.log('Device registration failed:', data.message);
    }
  } catch (error) {
    console.log('Push notification registration error:', error);
  }
};

export default function LoginScreen() {
  const router = useRouter();

  const { theme, setThemeMode } = useAppTheme();
  const colors = theme.colors;

  const styles = createStyles(colors);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      showMessage(
        'Missing Details',
        'Please enter your email and password.'
      );
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showMessage(
        'Invalid Email',
        'Please enter a valid email address.'
      );
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await parseResponse(response);

      if (!response.ok) {
        showMessage(
          'Login Failed',
          data.message || 'Invalid email or password.'
        );
        return;
      }

      if (!data.token) {
        showMessage(
          'Login Error',
          'Login token was not received.'
        );
        return;
      }

      // Save login token.
      await saveToken(data.token);

      // Restore the user's saved theme from MongoDB.
      await syncThemePreference(data.token, setThemeMode);

      // Synchronize both history features.
      await syncRecentlyViewed(data.token);
      await syncBrowsingHistory(data.token);

      // Register this device for push notifications.
      await registerDeviceForNotifications(data.token);

      // Display success and automatically navigate to Home.
      showMessage(
        'Login Successful',
        `Welcome back, ${data.user?.name || 'User'}! You are now logged in to FashionKart.`,
        () => router.replace('/')
      );
    } catch (error: any) {
      showMessage(
        'Connection Error',
        error.message ||
          'Unable to connect to FashionKart server. Please check your internet connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.backText}>← Back to Home</Text>
          </TouchableOpacity>

          <View style={styles.logoContainer}>
            <Text style={styles.logo}>FASHIONKART</Text>
            <Text style={styles.tagline}>STYLE THAT DEFINES YOU</Text>
          </View>

          <View style={styles.formContainer}>
            <Text style={styles.heading}>Welcome Back!</Text>

            <Text style={styles.subtitle}>
              Login to continue shopping with FashionKart.
            </Text>

            <Text style={styles.label}>Email Address</Text>

            <TextInput
              style={styles.input}
              placeholder="Enter your email"
              placeholderTextColor={colors.secondaryText}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.label}>Password</Text>

            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter your password"
                placeholderTextColor={colors.secondaryText}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />

              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
              >
                <Text style={styles.showPassword}>
                  {showPassword ? 'HIDE' : 'SHOW'}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.forgotButton}
              onPress={() =>
                showMessage(
                  'Forgot Password',
                  'Password recovery will be available in a future update.'
                )
              }
            >
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.loginButton}
              onPress={handleLogin}
              activeOpacity={0.8}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.loginButtonText}>LOGIN</Text>
              )}
            </TouchableOpacity>

            <View style={styles.registerContainer}>
              <Text style={styles.registerText}>
                Don't have an account?
              </Text>

              <TouchableOpacity
                onPress={() => router.push('/register')}
              >
                <Text style={styles.registerLink}> Register</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Text style={styles.footer}>
            © 2026 FashionKart. All rights reserved.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    keyboardContainer: {
      flex: 1,
    },

    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingBottom: 25,
    },

    backButton: {
      marginTop: 15,
    },

    backText: {
      fontSize: 15,
      color: colors.secondaryText,
      fontWeight: '500',
    },

    logoContainer: {
      alignItems: 'center',
      marginTop: 55,
      marginBottom: 45,
    },

    logo: {
      fontSize: 30,
      fontWeight: '900',
      color: colors.primary,
      letterSpacing: 2,
    },

    tagline: {
      fontSize: 10,
      color: colors.secondaryText,
      letterSpacing: 3,
      marginTop: 7,
    },

    formContainer: {
      width: '100%',
    },

    heading: {
      fontSize: 29,
      fontWeight: '800',
      color: colors.text,
    },

    subtitle: {
      fontSize: 14,
      color: colors.secondaryText,
      marginTop: 9,
      marginBottom: 30,
    },

    label: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 9,
      marginTop: 18,
    },

    input: {
      height: 53,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 15,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.card,
    },

    passwordContainer: {
      height: 53,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 15,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
    },

    passwordInput: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      color: colors.text,
    },

    showPassword: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '800',
    },

    forgotButton: {
      alignSelf: 'flex-end',
      marginTop: 15,
    },

    forgotText: {
      color: colors.primary,
      fontSize: 13,
      fontWeight: '600',
    },

    loginButton: {
      height: 54,
      backgroundColor: colors.primary,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 30,
    },

    loginButtonText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 1,
    },

    registerContainer: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 27,
    },

    registerText: {
      fontSize: 14,
      color: colors.secondaryText,
    },

    registerLink: {
      fontSize: 14,
      color: colors.primary,
      fontWeight: '800',
    },

    footer: {
      textAlign: 'center',
      color: colors.secondaryText,
      fontSize: 11,
      marginTop: 55,
    },
  });
