import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Configure how notifications appear when the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Register the device and obtain its Expo push token.
export const registerForPushNotificationsAsync = async (): Promise<
  string | null
> => {
  try {
    if (!Device.isDevice) {
      throw new Error(
        'Push notifications require a physical mobile device.'
      );
    }

    // Create Android notification channel.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'FashionKart Notifications',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }

    // Check notification permission.
    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();

    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } =
        await Notifications.requestPermissionsAsync();

      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      throw new Error('Notification permission was not granted.');
    }

    // Get the EAS project ID.
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    if (!projectId) {
      throw new Error(
        'EAS Project ID is missing. We will configure it in a later step.'
      );
    }

    // Generate Expo push token.
    const pushToken = (
      await Notifications.getExpoPushTokenAsync({
        projectId,
      })
    ).data;

    return pushToken;
  } catch (error) {
    console.error('Push notification registration error:', error);
    throw error;
  }
};

// Listen for notifications received while the app is open.
export const addNotificationReceivedListener = (
  callback: (notification: Notifications.Notification) => void
) => {
  return Notifications.addNotificationReceivedListener(callback);
};

// Listen when the user taps a notification.
export const addNotificationResponseListener = (
  callback: (
    response: Notifications.NotificationResponse
  ) => void
) => {
  return Notifications.addNotificationResponseReceivedListener(callback);
};