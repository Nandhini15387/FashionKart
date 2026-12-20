import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
} from 'expo-router';

import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { CartProvider } from '@/context/CartContext';
import {
  ThemeContextProvider,
  useAppTheme,
} from '@/context/ThemeContext';
import { WishlistProvider } from '@/context/WishlistContext';

function NotificationNavigation() {
  const router = useRouter();

  useEffect(() => {
  // Do not execute native notification APIs on web.
  if (Platform.OS === 'web') {
    return;
  }

  const handleNotificationResponse = (
      response: Notifications.NotificationResponse
    ) => {
      const data =
        response.notification.request.content.data as {
          screen?: string;
          productId?: string;
          orderId?: string;
        };

      if (data.productId) {
        router.push(`/product/${data.productId}` as any);
        return;
      }

      switch (data.screen) {
        case 'orders':
          router.push('/orders' as any);
          break;

        case 'cart':
          router.push('/cart');
          break;

        case 'wishlist':
          router.push('/wishlist');
          break;

        case 'home':
          router.push('/');
          break;

        default:
          router.push('/account');
          break;
      }
    };

    const subscription =
      Notifications.addNotificationResponseReceivedListener(
        handleNotificationResponse
      );

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          handleNotificationResponse(response);
        }
      })
      .catch((error) => {
        console.error(
          'Unable to retrieve notification response:',
          error
        );
      });

    return () => {
      subscription.remove();
    };
  }, [router]);

  return null;
}

function AppNavigation() {
  const { theme, isThemeLoaded } = useAppTheme();

  if (!isThemeLoaded) {
    return null;
  }

  const navigationTheme =
    theme.name === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider value={navigationTheme}>
      <NotificationNavigation />

      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="explore" />
        <Stack.Screen name="product/[id]" />
        <Stack.Screen name="cart" />
        <Stack.Screen name="wishlist" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="account" />
        <Stack.Screen name="addresses" />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <CartProvider>
      <WishlistProvider>
        <ThemeContextProvider>
          <AppNavigation />
        </ThemeContextProvider>
      </WishlistProvider>
    </CartProvider>
  );
}