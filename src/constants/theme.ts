import '@/global.css';

import { Platform } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';

export const Colors = {
  light: {
    text: '#000000',
    background: '#FFFFFF',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
    card: '#FFFFFF',
  },
  dark: {
    text: '#FFFFFF',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
    card: '#1E1E1E',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light &
  keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset =
  Platform.select({ ios: 50, android: 80 }) ?? 0;

export const MaxContentWidth = 800;

export type AppTheme = {
  name: string;

  colors: {
    text: string;
    background: string;
    backgroundElement: string;
    backgroundSelected: string;
    textSecondary: string;
    secondaryText: string;
    card: string;
    primary: string;
    secondary: string;
    border: string;
    success: string;
    error: string;
    warning: string;
    icon: string;
    tabBar: string;
  };

  typography: {
    small: number;
    body: number;
    subtitle: number;
    title: number;
    heading: number;
  };

  spacing: typeof Spacing;

  fonts: typeof Fonts;

  icons: {
    home: string;
    cart: string;
    wishlist: string;
    profile: string;
    search: string;
    settings: string;
    notification: string;
  };
};

const commonTypography = {
  small: 12,
  body: 14,
  subtitle: 16,
  title: 20,
  heading: 26,
};

const commonIcons = {
  home: 'home',
  cart: 'shopping-cart',
  wishlist: 'heart',
  profile: 'user',
  search: 'search',
  settings: 'settings',
  notification: 'bell',
};

export const lightTheme: AppTheme = {
  name: 'light',

  colors: {
    ...Colors.light,
    secondaryText: Colors.light.textSecondary,
    primary: '#E91E63',
    secondary: '#FCE4EC',
    border: '#E5E5E5',
    success: '#2E7D32',
    error: '#D32F2F',
    warning: '#ED6C02',
    icon: '#333333',
    tabBar: Colors.light.card,
  },

  typography: commonTypography,
  spacing: Spacing,
  fonts: Fonts,
  icons: commonIcons,
};

export const darkTheme: AppTheme = {
  name: 'dark',

  colors: {
    ...Colors.dark,
    secondaryText: Colors.dark.textSecondary,
    primary: '#FF4081',
    secondary: '#4A2635',
    border: '#383838',
    success: '#66BB6A',
    error: '#EF5350',
    warning: '#FFA726',
    icon: '#FFFFFF',
    tabBar: Colors.dark.card,
  },

  typography: commonTypography,
  spacing: Spacing,
  fonts: Fonts,
  icons: commonIcons,
};