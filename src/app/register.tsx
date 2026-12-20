import { useRouter } from 'expo-router';
import { useState } from 'react';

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

import * as Device from 'expo-device';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/ThemeContext';
import { API_URL, saveToken } from '../services/api';
import { registerForPushNotificationsAsync } from '../services/notifications';

export default function RegisterScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();

  const colors = theme.colors;
  const styles = createStyles(colors);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // CROSS-PLATFORM MESSAGE
  const showMessage = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // REGISTER MOBILE DEVICE FOR PUSH NOTIFICATIONS
  const registerDeviceForNotifications = async (token: string) => {
    try {
      if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
        return;
      }

      const pushToken = await registerForPushNotificationsAsync();

      if (!pushToken) {
        console.log(
          'Push notification registration skipped: No Expo push token available.'
        );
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
              Device.deviceName ||
              Device.modelName ||
              'Mobile Device',
          }),
        }
      );

      const responseText = await response.text();

      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          `Invalid server response: ${responseText.slice(0, 150)}`
        );
      }

      if (response.ok && data.success) {
        console.log(
          'Push notification device registered successfully.'
        );
      } else {
        console.log(
          'Device registration failed:',
          data.message
        );
      }
    } catch (error) {
      console.log(
        'Push notification registration error:',
        error
      );
    }
  };

  // REGISTER ACCOUNT
  const handleRegister = async () => {
    if (
      !name.trim() ||
      !email.trim() ||
      !mobile.trim() ||
      !password ||
      !confirmPassword
    ) {
      showMessage(
        'Missing Details',
        'Please fill in all the fields.'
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

    if (!/^\d{10}$/.test(mobile.trim())) {
      showMessage(
        'Invalid Mobile Number',
        'Please enter a valid 10-digit mobile number.'
      );
      return;
    }

    if (password.length < 8) {
      showMessage(
        'Weak Password',
        'Password must contain at least 8 characters.'
      );
      return;
    }

    if (password !== confirmPassword) {
      showMessage(
        'Password Mismatch',
        'Password and Confirm Password do not match.'
      );
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(
        `${API_URL}/api/auth/register`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            mobile: mobile.trim(),
            password,
            confirmPassword,
          }),
        }
      );

      const responseText = await response.text();

      let data;

      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(
          'Invalid response from FashionKart server. Please try again.'
        );
      }

      if (!response.ok) {
        showMessage(
          'Registration Failed',
          data.message || 'Unable to create your account.'
        );
        return;
      }

      // VERIFY JWT TOKEN
      if (!data.token) {
        throw new Error(
          'Account created, but authentication token was not received. Please log in.'
        );
      }

      // SAVE AUTHENTICATION TOKEN
      await saveToken(data.token);

      console.log(
        'New user authentication token saved successfully.'
      );

      // REGISTER MOBILE DEVICE
      await registerDeviceForNotifications(data.token);

      // WEB: REDIRECT TO LOGIN
      if (Platform.OS === 'web') {
        window.alert(
          'Registration Successful!\n\nYour FashionKart account has been created successfully.'
        );

        router.replace('/login');
        return;
      }

      // ANDROID / IOS: KEEP NATIVE ALERT
      Alert.alert(
        'Registration Successful',
        'Your FashionKart account has been created successfully!',
        [
          {
            text: 'Go to Login',
            onPress: () => router.replace('/login'),
          },
        ]
      );

    } catch (error) {
      console.log('Registration Error:', error);

      showMessage(
        'Registration Error',
        error instanceof Error
          ? error.message
          : 'Unable to complete registration. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            onPress={() => router.replace('/login')}
            style={styles.backButton}
          >
            <Text style={styles.backText}>← Back to Login</Text>
          </TouchableOpacity>

          <View style={styles.logoContainer}>
            <Text style={styles.logo}>FASHIONKART</Text>
            <Text style={styles.tagline}>STYLE THAT DEFINES YOU</Text>
          </View>

          <View style={styles.formContainer}>
            <Text style={styles.heading}>Create Account</Text>

            <Text style={styles.subtitle}>
              Join FashionKart and discover your style.
            </Text>

            <Text style={styles.label}>Full Name</Text>

            <TextInput
              style={styles.input}
              placeholder="Enter your full name"
              placeholderTextColor={colors.secondaryText}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />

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

            <Text style={styles.label}>Mobile Number</Text>

            <TextInput
              style={styles.input}
              placeholder="Enter 10-digit mobile number"
              placeholderTextColor={colors.secondaryText}
              keyboardType="number-pad"
              maxLength={10}
              value={mobile}
              onChangeText={setMobile}
            />

            <Text style={styles.label}>Password</Text>

            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Create a password"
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

            <Text style={styles.label}>Confirm Password</Text>

            <TextInput
              style={styles.input}
              placeholder="Re-enter your password"
              placeholderTextColor={colors.secondaryText}
              secureTextEntry={!showPassword}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />

            <TouchableOpacity
              style={[
                styles.registerButton,
                loading && styles.disabledButton,
              ]}
              onPress={handleRegister}
              activeOpacity={0.8}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.registerButtonText}>
                  CREATE ACCOUNT
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.loginContainer}>
              <Text style={styles.loginText}>
                Already have an account?
              </Text>

              <TouchableOpacity
                onPress={() => router.replace('/login')}
              >
                <Text style={styles.loginLink}> Login</Text>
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
      marginTop: 30,
      marginBottom: 30,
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
      fontSize: 28,
      fontWeight: '800',
      color: colors.text,
    },

    subtitle: {
      fontSize: 14,
      color: colors.secondaryText,
      marginTop: 8,
      marginBottom: 15,
    },

    label: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 8,
      marginTop: 15,
    },

    input: {
      height: 52,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      paddingHorizontal: 15,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.card,
    },

    passwordContainer: {
      height: 52,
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

    registerButton: {
      height: 54,
      backgroundColor: colors.primary,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 28,
    },

    disabledButton: {
      opacity: 0.6,
    },

    registerButtonText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: 1,
    },

    loginContainer: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 25,
    },

    loginText: {
      fontSize: 14,
      color: colors.secondaryText,
    },

    loginLink: {
      fontSize: 14,
      color: colors.primary,
      fontWeight: '800',
    },

    footer: {
      textAlign: 'center',
      color: colors.secondaryText,
      fontSize: 11,
      marginTop: 35,
    },
  });