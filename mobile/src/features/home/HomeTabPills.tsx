/**
 * Home pills (round 3, R6): one per enabled feature. Tapping a pill switches the summary shown
 * below it (it does not leave Home). The pill for the time of day carries the "Now" marker.
 *
 * Device bug B4: the row scrolls from edge to edge of the screen, keeps the selected pill in view
 * (also when larger text or another language makes the pills wider) and fades out at an end that
 * hides more pills, so a cut pill reads as "scroll for more".
 */
import { useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { AppPressable } from '@/components/ui/AppPressable';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { edgeFades, scrollToShow, type RowItem } from '@/lib/scroll-layout';
import { useTheme } from '@/providers/ThemeProvider';
import { fontSize, fontWeight, MIN_TOUCH_SIZE, radius, spacing } from '@/lib/theme';
import type { HomeTab } from '@/domain/rules/home-tabs';

/** Width of the fade over an end of the row that hides more pills. */
const FADE_WIDTH = spacing.xl;
/** How much of the next pill stays visible when the selected one is scrolled into view. */
const PEEK = spacing.xl;

export interface HomeTabPillsProps {
  tabs: readonly HomeTab[];
  selected: HomeTab | null;
  recommended: HomeTab | null;
  onSelect: (tab: HomeTab) => void;
  /**
   * Side padding of the screen around the row. The row then scrolls from edge to edge of the
   * screen, while its first and last pills line up with the rest of the content.
   */
  edgeInset?: number;
}

/** i18n key of each pill's label (the bottom bar's names). */
export const HOME_TAB_LABEL: Record<HomeTab, string> = {
  stock: 'tabs.stock',
  requisition: 'tabs.requisition',
  commands: 'tabs.commands',
  receive: 'tabs.receive',
  menu: 'tabs.menu',
};

export function HomeTabPills({
  tabs,
  selected,
  recommended,
  onSelect,
  edgeInset = 0,
}: HomeTabPillsProps) {
  const { t } = useTranslation();
  const tk = useTheme();
  const reduceMotion = useReduceMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollX = useRef(0);
  const [pills, setPills] = useState<Partial<Record<HomeTab, RowItem>>>({});
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [fades, setFades] = useState({ start: false, end: false });

  const updateFades = (x: number, viewport: number, content: number) => {
    const next = edgeFades({ scrollX: x, viewportWidth: viewport, contentWidth: content });
    setFades((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  };

  const onPillLayout = (tab: HomeTab) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setPills((prev) => {
      const known = prev[tab];
      return known && known.x === x && known.width === width
        ? prev
        : { ...prev, [tab]: { x, width } };
    });
  };

  // Keep the selected pill in view: after the first layout, when the selection changes and when
  // the pills change width.
  const selectedPill = selected ? pills[selected] : undefined;
  useEffect(() => {
    if (!selectedPill || viewportWidth <= 0) return;
    const target = scrollToShow(
      { scrollX: scrollX.current, viewportWidth, contentWidth },
      selectedPill,
      PEEK,
    );
    if (Math.abs(target - scrollX.current) < 1) return;
    scrollRef.current?.scrollTo({ x: target, animated: !reduceMotion });
  }, [selectedPill, viewportWidth, contentWidth, reduceMotion]);

  if (tabs.length === 0) return null;
  return (
    <View style={{ marginHorizontal: -edgeInset }}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { paddingHorizontal: edgeInset }]}
        scrollEventThrottle={16}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          setViewportWidth(width);
          updateFades(scrollX.current, width, contentWidth);
        }}
        onContentSizeChange={(width) => {
          setContentWidth(width);
          updateFades(scrollX.current, viewportWidth, width);
        }}
        onScroll={(event) => {
          scrollX.current = event.nativeEvent.contentOffset.x;
          updateFades(scrollX.current, viewportWidth, contentWidth);
        }}
        accessibilityRole="tablist"
      >
        {tabs.map((tab) => {
          const isSelected = tab === selected;
          const isNow = tab === recommended;
          const label = t(HOME_TAB_LABEL[tab]);
          return (
            <AppPressable
              key={tab}
              onPress={() => onSelect(tab)}
              onLayout={onPillLayout(tab)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={isNow ? t('home.tabA11yNow', { label }) : label}
              style={({ pressed }) => [
                styles.pill,
                {
                  backgroundColor: isSelected ? tk.primary : tk.surfaceRaised,
                  borderColor: isSelected ? tk.primary : tk.border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.label, { color: isSelected ? tk.onPrimary : tk.text }]}>
                {label}
              </Text>
              {isNow ? (
                <View
                  style={[
                    styles.now,
                    { backgroundColor: isSelected ? tk.onPrimary : tk.primaryTint },
                  ]}
                >
                  <Text
                    style={[styles.nowText, { color: isSelected ? tk.primary : tk.onPrimaryTint }]}
                  >
                    {t('home.tabNow')}
                  </Text>
                </View>
              ) : null}
            </AppPressable>
          );
        })}
      </ScrollView>
      {fades.start ? <EdgeFade side="start" color={tk.surface} /> : null}
      {fades.end ? <EdgeFade side="end" color={tk.surface} /> : null}
    </View>
  );
}

/** Screen colour fading to transparent over an end of the row that hides more pills. */
function EdgeFade({ side, color }: { side: 'start' | 'end'; color: string }) {
  const id = `homePillsFade-${side}`;
  const solidAtLeft = side === 'start';
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.fade, solidAtLeft ? styles.fadeStart : styles.fadeEnd]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={solidAtLeft ? 1 : 0} />
            <Stop offset="1" stopColor={color} stopOpacity={solidAtLeft ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_SIZE,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  pressed: { opacity: 0.75 },
  label: { fontSize: fontSize.base, fontWeight: fontWeight.bold },
  now: { paddingHorizontal: spacing.xs + 2, paddingVertical: 2, borderRadius: radius.sm },
  nowText: { fontSize: fontSize.xs, fontWeight: fontWeight.bold, textTransform: 'uppercase' },
  fade: { position: 'absolute', top: 0, bottom: 0, width: FADE_WIDTH },
  fadeStart: { left: 0 },
  fadeEnd: { right: 0 },
});
