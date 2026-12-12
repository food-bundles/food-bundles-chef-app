import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { UtensilsCrossed } from 'lucide-react-native';
import { useTheme } from '@/providers/ThemeProvider';
import { spacing, fontSize, fontWeight } from '@/lib/theme';

/**
 * Menu management screen - placeholder for future implementation
 */
export default function MenuScreen() {
  const { t } = useTranslation();
  const tokens = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: tokens.surface }]}>
      <View style={styles.content}>
        <UtensilsCrossed size={64} color={tokens.textMuted} strokeWidth={1.5} />
        <Text style={[styles.title, { marginTop: spacing.lg, color: tokens.textMuted }]}>
          {t('menu.comingSoon', 'Menu Management Coming Soon')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    textAlign: 'center',
  },
});
