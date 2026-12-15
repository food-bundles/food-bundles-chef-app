import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { OptionPickerSheet } from '@/components/ui/OptionPickerSheet';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, radius, spacing } from '@/lib/theme';
import { timeSlots } from './kitchen-schema';

export interface TimeSelectFieldProps {
  label: string;
  /** "HH:MM", or empty when not set. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

/**
 * Opening / closing time chosen from a list (every 15 minutes) instead of typed text, so the
 * value is always a valid 24-hour time. Styled like AppTextField.
 */
export function TimeSelectField({ label, value, onChange, error }: TimeSelectFieldProps) {
  const { t } = useTranslation();
  const tokens = useTheme();
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () => timeSlots(15, value).map((slot) => ({ value: slot, label: slot })),
    [value],
  );
  const borderColor = error ? tokens.danger : tokens.border;

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: tokens.textMuted }]}>{label}</Text>
      <AppPressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value || t('kitchens.timeNotSet') }}
        accessibilityHint={t('kitchens.timePickHint')}
        style={[styles.row, { backgroundColor: tokens.surfaceRaised, borderColor }]}
      >
        <Text style={[styles.value, { color: value ? tokens.text : tokens.placeholder }]}>
          {value || t('kitchens.timeNotSet')}
        </Text>
        <ChevronDown size={18} color={tokens.textMuted} />
      </AppPressable>
      {error ? (
        <Text style={[styles.error, { color: tokens.danger }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <OptionPickerSheet
        visible={open}
        title={label}
        options={options}
        selected={value || null}
        onSelect={(next) => {
          onChange(next);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  label: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    borderWidth: 1.5,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  value: { fontSize: fontSize.base },
  error: { fontSize: fontSize.xs },
});
