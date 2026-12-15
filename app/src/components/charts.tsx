import { useState } from 'react';
import { Text, View } from 'react-native';
import { useBrand } from '../lib/useBrand';
import { useUi } from './ui';

/** A line with a soft fill under it, drawn from plain views (no extra packages). Values are Odoo's own numbers. */
export function LineChart({ values, height = 80, testID }: { values: number[]; height?: number; testID?: string }) {
  const { colors } = useBrand();
  const [w, setW] = useState(0);
  const max = Math.max(...values, 1);
  const n = values.length;
  if (n < 2) return null;
  const step = w / (n - 1);
  const y = (v: number) => height - 6 - (v / max) * (height - 14);
  const segs = [];
  for (let i = 0; i < n - 1; i++) {
    const x1 = i * step, y1 = y(values[i]!), x2 = (i + 1) * step, y2 = y(values[i + 1]!);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    segs.push(
      <View key={i}>
        <View style={{ position: 'absolute', left: x1, width: step, top: Math.min(y1, y2), bottom: 0, backgroundColor: colors.tint, opacity: 0.7 }} />
        <View style={{ position: 'absolute', left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1.5, width: len, height: 3, borderRadius: 2, backgroundColor: colors.accent, transform: [{ rotate: `${ang}rad` }] }} />
      </View>,
    );
  }
  return (
    <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, overflow: 'hidden', marginVertical: 4 }}>
      {w ? segs : null}
    </View>
  );
}

/** Paired columns, this year dark and last year light, with month letters under them. */
export function ColumnChart({ now, before, labels, height = 130, testID }: { now: number[]; before: number[]; labels: string[]; height?: number; testID?: string }) {
  const { colors } = useBrand();
  const s = useUi();
  const max = Math.max(...now, ...before, 1);
  const h = (v: number) => Math.max(2, (v / max) * (height - 4));
  return (
    <View testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 4 }}>
        {now.map((v, i) => (
          <View key={i} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}>
            <View style={{ flex: 1, height: h(before[i] ?? 0), backgroundColor: colors.tint, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
            <View style={{ flex: 1, height: h(v), backgroundColor: colors.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
        {labels.map((l, i) => (
          <Text key={i} style={[s.muted, { flex: 1, fontSize: 11, textAlign: 'center' }]}>{l}</Text>
        ))}
      </View>
    </View>
  );
}

/** One bar split in two (money in and money out), with the shares as widths. */
export function SplitBar({ a, b, testID }: { a: number; b: number; testID?: string }) {
  const { colors } = useBrand();
  const total = a + b;
  const pa = total > 0 ? Math.max(4, (a / total) * 100) : 50;
  return (
    <View testID={testID} style={{ flexDirection: 'row', height: 18, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.line }}>
      <View style={{ width: `${pa}%`, backgroundColor: colors.accent }} />
      <View style={{ flex: 1, backgroundColor: colors.warn }} />
    </View>
  );
}

/** Two thin bars under each other: sold and cost, to the same scale. */
export function PairBars({ top, bottom, max }: { top: number; bottom: number; max: number }) {
  const { colors } = useBrand();
  const w = (v: number) => `${Math.max(2, (Math.max(v, 0) / Math.max(max, 1)) * 100)}%` as const;
  return (
    <View style={{ gap: 3 }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line }}><View style={{ height: 8, borderRadius: 4, width: w(top), backgroundColor: colors.accent }} /></View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line }}><View style={{ height: 8, borderRadius: 4, width: w(bottom), backgroundColor: colors.warn }} /></View>
    </View>
  );
}
