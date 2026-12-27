import { useState, useEffect } from 'react';
import { StyleSheet, Keyboard } from 'react-native';
import { AppPressable } from './AppPressable';
import { Bot } from 'lucide-react-native';
import { useRouter, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/providers/ThemeProvider';

export interface FloatingAIButtonProps {
  /** Distance from the bottom of the screen it sits in (a tab screen ends at the tab bar). */
  bottomOffset?: number;
}

const FAB_SIZE = 56;
const FAB_GAP = 16;

/**
 * Height of the button's top edge above the bottom of the screen it floats over (default offset).
 * Scrolling screens end past it (`scrollEndPadding`) so it never covers their last items (round 3,
 * R6 and device bug B4: the quick actions and the history on Home).
 */
export const FAB_TOP = FAB_GAP + FAB_SIZE;

/** The one AI entry point: bottom-right, 16 pt above the tab bar. Long press = voice. */
export function FloatingAIButton({ bottomOffset = FAB_GAP }: FloatingAIButtonProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const tokens = useTheme();
  const pathname = usePathname();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Hide on agent screen itself and while keyboard is open (D2)
  const isAgentScreen = pathname === '/(app)/agent' || pathname.includes('/agent');
  if (isAgentScreen || keyboardVisible) return null;

  const openAssistant = () => router.push('/(app)/agent');
  // Hands-busy shortcut: long-press goes straight to push-to-talk.
  const openVoice = () => router.push({ pathname: '/(app)/agent', params: { voice: '1' } });

  return (
    <AppPressable
      onPress={openAssistant}
      onLongPress={openVoice}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={t('agent.openAssistant')}
      accessibilityHint={t('agent.fabHint')}
      accessibilityActions={[{ name: 'talk', label: t('agent.voice.start') }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'talk') openVoice();
      }}
      style={({ pressed }) => [
        styles.fab,
        {
          bottom: bottomOffset,
          backgroundColor: tokens.primary,
          shadowColor: tokens.actionShadow,
          shadowOpacity: tokens.actionShadowOpacity,
        },
        pressed && styles.pressed,
      ]}
    >
      <Bot size={24} color={tokens.onPrimary} />
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 8,
    zIndex: 100,
  },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
});
