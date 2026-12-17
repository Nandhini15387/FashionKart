import { View, type ViewProps } from 'react-native';

import { ThemeColor } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

export type ThemedViewProps = ViewProps & {
  lightColor?: string;
  darkColor?: string;
  type?: ThemeColor;
};

export function ThemedView({
  style,
  lightColor,
  darkColor,
  type,
  ...otherProps
}: ThemedViewProps) {
  const { theme } = useAppTheme();

  const backgroundColor = type
    ? theme.colors[type]
    : theme.colors.background;

  return (
    <View
      style={[
        {
          backgroundColor,
        },
        style,
      ]}
      {...otherProps}
    />
  );
}