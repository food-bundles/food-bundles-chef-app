import type { ComponentProps } from 'react';
import type { TextInput } from 'react-native';
import { useTheme } from '@/providers/ThemeProvider';
import { PlainTextInput } from './PlainTextInput';

export type ThemedTextInputProps = ComponentProps<typeof TextInput>;

/**
 * TextInput whose keyboard and placeholder follow the in-app theme (not just the device), with
 * normal letter spacing (see PlainTextInput).
 */
export function ThemedTextInput({ keyboardAppearance, placeholderTextColor, ...rest }: ThemedTextInputProps) {
  const tokens = useTheme();
  return (
    <PlainTextInput
      keyboardAppearance={keyboardAppearance ?? tokens.scheme}
      placeholderTextColor={placeholderTextColor ?? tokens.placeholder}
      {...rest}
    />
  );
}
