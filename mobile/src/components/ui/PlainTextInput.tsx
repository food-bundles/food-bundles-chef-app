import { StyleSheet, TextInput } from 'react-native';
import type { ComponentProps, ComponentRef, Ref } from 'react';

export type PlainTextInputProps = ComponentProps<typeof TextInput> & {
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

/**
 * TextInput with normal letter spacing.
 *
 * On iOS a placeholder without an explicit letterSpacing was drawn with wide gaps between the
 * letters ("N o t e  f o r ..."). A field that sets its own letterSpacing still wins.
 */
export function PlainTextInput({ style, ...rest }: PlainTextInputProps) {
  return <TextInput {...rest} style={[styles.base, style]} />;
}

const styles = StyleSheet.create({
  base: { letterSpacing: 0 },
});
