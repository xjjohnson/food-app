/**
 * The app's building blocks: page, header, cards, buttons, rows, fields and
 * switches. Colors come from the Odoo company (lib/useBrand.tsx). Text and
 * buttons stay big, so they work with floury hands and in a busy market.
 */
import { router } from 'expo-router';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Palette } from '../lib/palette';
import { runInnerBack } from '../lib/innerBack';
import { log } from '../lib/log';
import { badgeText } from '../lib/badges';
import { useBrand, useStyles } from '../lib/useBrand';
import { useBadges } from '../lib/useBadges';

export const TOUCH = 52;

/** The page look: clean everywhere, "cookbook" (paper, dashed cards, serif titles) on recipe pages. */
export type Look = 'clean' | 'cookbook';
const LookContext = createContext<Look>('clean');
/** True inside a Card: rows there stay flat. A tappable row on the bare page becomes its own card with a small tile. */
const InCard = createContext(false);
export const useLook = () => useContext(LookContext);
/** Wrap recipe pages in this to give them the cookbook look. */
export function LookScope({ look, children }: { look: Look; children: ReactNode }) {
  return <LookContext.Provider value={look}>{children}</LookContext.Provider>;
}
const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });
/** Warm paper tones for the cookbook look in light mode; dark mode keeps the brand dark colors. */
export const PAPER = { page: '#FFFBEF', card: '#FFFDF6', edge: '#C9A66B' };

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: c.bg },
    head: { backgroundColor: c.head, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: 12 },
    headTitle: { flex: 1, color: c.onHead, fontSize: 22, fontWeight: '800' },
    headBack: { minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center' },
    headBackText: { color: c.onHead, fontSize: 18, fontWeight: '700' },
    logo: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#FFFFFF' },
    footer: { paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line },
    sheet: { backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 12, maxHeight: '85%' },
    scroll: { padding: 16, gap: 16, paddingBottom: 120 },
    card: { backgroundColor: c.card, borderRadius: 20, borderWidth: 0, padding: 16, gap: 12, shadowColor: '#1E143C', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
    cardTitle: { fontSize: 20, fontWeight: '800', color: c.text },
    body: { fontSize: 17, color: c.text, lineHeight: 24 },
    muted: { fontSize: 15, color: c.muted, lineHeight: 21 },
    button: { minHeight: TOUCH, borderRadius: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent },
    buttonText: { fontSize: 18, fontWeight: '800', color: c.onAccent },
    plain: { backgroundColor: c.card, borderWidth: 1.5, borderColor: c.line },
    plainText: { color: c.text },
    danger: { backgroundColor: c.stop },
    dangerText: { color: c.onStop },
    pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
    disabled: { opacity: 0.45 },
    row: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
    rowText: { flex: 1, gap: 2 },
    navCard: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 20, borderWidth: 0, paddingHorizontal: 14, paddingVertical: 10, shadowColor: '#1E143C', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
    tile: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    tileText: { fontSize: 16, fontWeight: '800', color: c.onAccent },
    rowTextWithValue: { flexGrow: 1, flexShrink: 0, flexBasis: '45%', gap: 2 },
    rowTitle: { fontSize: 18, fontWeight: '700', color: c.text },
    rowValue: { fontSize: 16, color: c.muted, flexShrink: 1, textAlign: 'right' },
    label: { fontSize: 15, fontWeight: '700', color: c.muted },
    input: { minHeight: TOUCH, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, paddingHorizontal: 14, fontSize: 18, color: c.text, backgroundColor: c.card },
    chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.tint, alignSelf: 'flex-start' },
    chipText: { fontSize: 14, fontWeight: '800', color: c.text },
    error: { fontSize: 16, fontWeight: '700', color: c.stop },
    segment: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    segItem: { minHeight: 44, borderRadius: 999, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card },
    segOn: { backgroundColor: c.accent, borderColor: c.accent },
    segText: { fontSize: 16, fontWeight: '700', color: c.text },
    segTextOn: { color: c.onAccent },
  });

export function useUi() {
  return useStyles(makeStyles);
}

/** A page with the brand header. `back` shows a Back button (full pages); the home screen has none. */
export function Screen({ title, subtitle, back = true, children, right, testID, onRefresh, footer }: { footer?: ReactNode; title: string; subtitle?: string; back?: boolean; children: ReactNode; right?: ReactNode; testID?: string; onRefresh?: () => Promise<unknown> | void }) {
  const s = useUi();
  const { brand, dark } = useBrand();
  const look = useLook();
  const paper = look === 'cookbook' && !dark;
  const [refreshing, setRefreshing] = useState(false);
  // A trail of screens in the log: the id of the screen, not what is on it.
  useEffect(() => {
    log.info('screen', testID ?? title);
  }, [testID, title]);
  return (
    <SafeAreaView style={[s.page, paper && { backgroundColor: PAPER.page }]} edges={['top', 'left', 'right']} testID={testID}>
      <View style={s.head}>
        <View pointerEvents="none" style={{ position: 'absolute', right: -50, top: -70, width: 190, height: 190, borderRadius: 95, backgroundColor: '#FFFFFF', opacity: 0.1 }} />
        {back ? (
          <Pressable onPress={() => {
              if (!runInnerBack()) router.canGoBack() ? router.back() : router.replace('/');
            }} style={s.headBack} accessibilityRole="button" accessibilityLabel="Back" testID="back">
            <Text style={s.headBackText}>‹ Back</Text>
          </Pressable>
        ) : brand.logo ? (
          <Image source={{ uri: brand.logo }} style={s.logo} resizeMode="contain" accessibilityLabel={`${brand.name} logo`} testID="brand-logo" />
        ) : null}
        {subtitle ? (
          <View style={{ flex: 1 }}>
            <Text style={[s.headTitle, { flex: 0 }, look === 'cookbook' && { fontFamily: SERIF }]} accessibilityRole="header" numberOfLines={1}>
              {title}
            </Text>
            <Text style={{ color: s.headTitle.color, opacity: 0.85, fontSize: 14 }} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        ) : (
          <Text style={[s.headTitle, look === 'cookbook' && { fontFamily: SERIF }]} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
        )}
        {right}
      </View>
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        testID={testID ? `${testID}-scroll` : undefined}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                Promise.resolve(onRefresh()).finally(() => setRefreshing(false));
              }}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
      {footer ? <View style={[s.footer, paper && { backgroundColor: PAPER.page }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ title, children, testID }: { title?: string; children: ReactNode; testID?: string }) {
  const s = useUi();
  const look = useLook();
  const { dark } = useBrand();
  const book = look === 'cookbook';
  return (
    <View style={[s.card, book && { borderStyle: 'dashed', borderWidth: 2, borderRadius: 6 }, book && !dark && { backgroundColor: PAPER.card, borderColor: PAPER.edge }]} testID={testID}>
      {title ? (
        <Text style={[s.cardTitle, book && { fontFamily: SERIF }]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <InCard.Provider value>{children}</InCard.Provider>
    </View>
  );
}

/** A small red count dot. Nothing for zero. */
export function Badge({ count, testID, style }: { count?: number; testID?: string; style?: object }) {
  const { colors } = useBrand();
  if (!count || count < 1) return null;
  return (
    <View
      accessibilityLabel={`${count} waiting`}
      testID={testID}
      style={[{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.stop }, style]}
    >
      <Text style={{ color: colors.onStop, fontSize: 12, fontWeight: '800' }}>{badgeText(count)}</Text>
    </View>
  );
}

/** A small label above a group of rows on the bare page. */
export function SectionLabel({ children }: { children: ReactNode }) {
  const s = useUi();
  return <Text style={[s.label, { textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }]}>{children}</Text>;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const s = useUi();
  return <Text style={muted ? s.muted : s.body}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  const s = useUi();
  // What the person saw goes in the log too, so the log shows why a screen failed.
  const text = typeof children === 'string' ? children : Array.isArray(children) ? children.filter((c) => typeof c === 'string').join('') : '';
  useEffect(() => {
    if (text) log.warn('screen', `shown: ${text}`);
  }, [text]);
  return (
    <Text style={s.error} accessibilityRole="alert">
      {children}
    </Text>
  );
}

export function Button({ label, onPress, kind = 'main', disabled, busy, testID }: { label: string; onPress: () => void; kind?: 'main' | 'plain' | 'danger'; disabled?: boolean; busy?: boolean; testID?: string }) {
  const s = useUi();
  const { colors } = useBrand();
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      testID={testID}
      style={({ pressed }) => [s.button, kind === 'plain' && s.plain, kind === 'danger' && s.danger, pressed && s.pressed, off && s.disabled]}
    >
      {busy ? <ActivityIndicator color={kind === 'plain' ? colors.text : colors.onAccent} /> : <Text style={[s.buttonText, kind === 'plain' && s.plainText, kind === 'danger' && s.dangerText]}>{label}</Text>}
    </Pressable>
  );
}

/** A row with a title, optional detail under it, and a value or control on the right. */
export function Row({ title, detail, value, onPress, right, testID, badge }: { title: string; detail?: string; value?: string; onPress?: () => void; right?: ReactNode; testID?: string; badge?: number }) {
  const s = useUi();
  const fromTabs = useBadges().rows;
  const count = badge ?? (testID ? fromTabs[testID] : undefined);
  const inCard = useContext(InCard);
  if (!inCard) {
    const body = (
      <>
        {onPress && value === undefined && !right ? (
          <View style={s.tile}>
            <Text style={s.tileText}>{title.charAt(0).toUpperCase()}</Text>
            <Badge count={count} testID={testID ? `${testID}-badge` : undefined} style={{ position: 'absolute', top: -7, right: -7 }} />
          </View>
        ) : null}
        <View style={value !== undefined ? s.rowTextWithValue : s.rowText}>
          <Text style={s.rowTitle}>{title}</Text>
          {detail ? <Text style={s.muted}>{detail}</Text> : null}
        </View>
        {value !== undefined ? <Text style={s.rowValue}>{value}</Text> : null}
        {right}
        {onPress ? <Text style={s.rowValue}>›</Text> : null}
      </>
    );
    if (!onPress)
      return (
        <View style={s.navCard} testID={testID}>
          {body}
        </View>
      );
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.navCard, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={title} testID={testID}>
        {body}
      </Pressable>
    );
  }
  const inner = (
    <>
      <View style={value !== undefined ? s.rowTextWithValue : s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {detail ? <Text style={s.muted}>{detail}</Text> : null}
      </View>
      {value !== undefined ? <Text style={s.rowValue}>{value}</Text> : null}
      {right}
      {count ? <Badge count={count} testID={testID ? `${testID}-badge` : undefined} /> : null}
      {onPress ? <Text style={s.rowValue}>›</Text> : null}
    </>
  );
  if (!onPress)
    return (
      <View style={s.row} testID={testID}>
        {inner}
      </View>
    );
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={title} testID={testID}>
      {inner}
    </Pressable>
  );
}

export function SwitchRow({ title, detail, value, onChange, disabled, testID }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID?: string }) {
  const { colors } = useBrand();
  return (
    <Row
      title={title}
      detail={detail}
      right={<Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.accent, false: colors.line }} accessibilityLabel={title} testID={testID} />}
    />
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const s = useUi();
  const { colors } = useBrand();
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel={label} {...props} />
    </View>
  );
}

/** A short row: the label on the left, a small box to type in on the right. */
export function InlineField({ label, width = 150, ...props }: TextInputProps & { label: string; width?: number }) {
  const s = useUi();
  const { colors } = useBrand();
  return (
    <View style={s.row}>
      <Text style={[s.rowTitle, { flex: 1 }]}>{label}</Text>
      <TextInput style={[s.input, { width, minHeight: 44, textAlign: 'right' }]} placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel={label} {...props} />
    </View>
  );
}

/** A small round-ended button for one line: a unit, an arrow, a bin. */
export function MiniButton({ label, onPress, disabled, danger, testID, accessibilityLabel }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean; testID?: string; accessibilityLabel?: string }) {
  const s = useUi();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} testID={testID} style={({ pressed }) => [{ minWidth: 44, minHeight: 44, borderRadius: 22, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }, danger ? s.danger : s.chip, { alignSelf: 'auto' }, disabled && s.disabled, pressed && s.pressed]}>
      <Text style={[s.buttonText, { fontSize: 16 }, danger ? s.dangerText : s.plainText]}>{label}</Text>
    </Pressable>
  );
}

/** A panel that slides up from the bottom. The page behind stays where it is. */
export function Sheet({ title, onClose, children, testID }: { title: string; onClose: () => void; children: ReactNode; testID?: string }) {
  const s = useUi();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} visible>
      <View style={{ flex: 1, justifyContent: 'flex-end' }} testID={testID}>
        <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#00000066' }} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[s.cardTitle, { flex: 1 }]} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel="Close" testID="sheet-close">
              <Text style={s.rowValue}>✕</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A small pop-up list to pick one thing: a unit, or what to do with a line. */
export function Menu({ title, items, onClose }: { title?: string; items: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean; testID?: string }[]; onClose: () => void }) {
  const s = useUi();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} visible>
      <View style={{ flex: 1, justifyContent: 'center', padding: 32 }}>
        <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#00000066' }} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.card, { maxHeight: '70%', padding: 8, gap: 0 }]}>
          {title ? <Text style={[s.label, { padding: 10 }]}>{title}</Text> : null}
          <ScrollView keyboardShouldPersistTaps="handled">
            {items.map((it) => (
              <Pressable key={it.label} disabled={it.disabled} onPress={() => { onClose(); it.onPress(); }} style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 }, it.disabled && s.disabled, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={it.label} testID={it.testID}>
                <Text style={[s.rowTitle, { fontWeight: '600' }, it.danger && { color: s.error.color }]}>{it.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function Chip({ label, testID }: { label: string; testID?: string }) {
  const s = useUi();
  return (
    <View style={s.chip} testID={testID}>
      <Text style={s.chipText}>{label}</Text>
    </View>
  );
}

/** A row of choices, one picked. */
export function Segments<T extends string>({ options, value, onChange, testID }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string }) {
  const s = useUi();
  return (
    <View style={s.segment} testID={testID} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} style={[s.segItem, on && s.segOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={o.label} testID={testID ? `${testID}-${o.id}` : undefined}>
            <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row of colored status buttons: green is fine, orange needs a look, red is late. Each shows a count. */
export function StatusButtons({ items, testID }: { items: { label: string; count: number | null; tone: 'good' | 'warn' | 'bad'; onPress: () => void; testID: string }[]; testID?: string }) {
  const { colors } = useBrand();
  const tones = { good: '#2F7D52', warn: '#C26A0E', bad: colors.stop };
  return (
    <View style={{ flexDirection: 'row', gap: 10 }} testID={testID}>
      {items.map((i) => (
        <Pressable
          key={i.testID}
          onPress={i.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${i.label}: ${i.count ?? 'loading'}`}
          testID={i.testID}
          style={({ pressed }) => ({ flex: 1, minHeight: 84, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: tones[i.tone], opacity: pressed ? 0.75 : 1 })}
        >
          <Text style={{ fontSize: 30, fontWeight: '800', color: '#FFFFFF' }}>{i.count === null ? '·' : String(i.count)}</Text>
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' }}>{i.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One list card for Sell lists: name first, number and date under it, a small colored tag, the amount big on the right. */
export function ListRow({ title, detail, lines, tag, amount, onPress, testID }: { title: string; detail?: string; lines?: string[]; tag?: { label: string; tone: 'good' | 'warn' | 'bad' | 'plain' }; amount?: string; onPress?: () => void; testID?: string }) {
  const s = useUi();
  const { colors } = useBrand();
  const bg = tag ? { good: '#2F7D52', warn: '#C26A0E', bad: colors.stop, plain: '#6B7280' }[tag.tone] : '';
  const body = (
    <>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {detail ? <Text style={s.muted}>{detail}</Text> : null}
        {lines?.map((l, i) => (
          <Text key={i} style={s.muted}>{l}</Text>
        ))}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {amount ? <Text style={[s.rowTitle, { fontSize: 18 }]}>{amount}</Text> : null}
        {tag ? (
          <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>{tag.label}</Text>
          </View>
        ) : null}
      </View>
    </>
  );
  if (!onPress)
    return (
      <View style={s.navCard} testID={testID}>
        {body}
      </View>
    );
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.navCard, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={title} testID={testID}>
      {body}
    </Pressable>
  );
}

/** A big button tile for standing-up work (market day): large text, easy to hit. */
export function BigTile({ label, detail, onPress, testID }: { label: string; detail?: string; onPress: () => void; testID?: string }) {
  const { colors } = useBrand();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minHeight: 104, borderRadius: 16, padding: 14, justifyContent: 'space-between', backgroundColor: colors.accent, opacity: pressed ? 0.75 : 1 })}
    >
      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.onAccent }}>{label}</Text>
      {detail ? <Text style={{ fontSize: 14, color: colors.onAccent }}>{detail}</Text> : null}
    </Pressable>
  );
}
