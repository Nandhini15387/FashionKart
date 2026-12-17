import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react';
import { useColorScheme } from 'react-native';

import {
    AppTheme,
    ThemeMode,
    darkTheme,
    lightTheme,
} from '@/constants/theme';

const THEME_STORAGE_KEY = 'fashionkart_theme';

type ThemeContextType = {
  theme: AppTheme;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  isThemeLoaded: boolean;
};

const ThemeContext = createContext<ThemeContextType | undefined>(
  undefined
);

export function ThemeContextProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const deviceColorScheme = useColorScheme();

  const [themeMode, setThemeModeState] =
    useState<ThemeMode>('system');

  const [isThemeLoaded, setIsThemeLoaded] = useState(false);

  // Load the saved theme preference.
  useEffect(() => {
    const loadThemePreference = async () => {
      try {
        const savedTheme = await AsyncStorage.getItem(
          THEME_STORAGE_KEY
        );

        if (
          savedTheme === 'system' ||
          savedTheme === 'light' ||
          savedTheme === 'dark'
        ) {
          setThemeModeState(savedTheme);
        }
      } catch (error) {
        console.error('Unable to load theme preference:', error);
      } finally {
        setIsThemeLoaded(true);
      }
    };

    loadThemePreference();
  }, []);

  // Save the user's theme preference.
  const setThemeMode = async (mode: ThemeMode) => {
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
      setThemeModeState(mode);
    } catch (error) {
      console.error('Unable to save theme preference:', error);
      throw error;
    }
  };

  // Determine whether light or dark theme should be active.
  const activeTheme =
    themeMode === 'system'
      ? deviceColorScheme === 'dark'
        ? darkTheme
        : lightTheme
      : themeMode === 'dark'
        ? darkTheme
        : lightTheme;

  const value = useMemo(
    () => ({
      theme: activeTheme,
      themeMode,
      setThemeMode,
      isThemeLoaded,
    }),
    [activeTheme, themeMode, isThemeLoaded]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error(
      'useAppTheme must be used inside ThemeContextProvider'
    );
  }

  return context;
}