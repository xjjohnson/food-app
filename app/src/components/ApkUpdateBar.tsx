import * as Linking from 'expo-linking';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { APK_MANIFEST_URL, checkForApk, type ApkCheck } from '../lib/apkUpdate';
import { isCheckDue } from '../lib/otaUpdate';
import type { Palette } from '../lib/palette';
import { useAppForeground } from '../lib/useAppForeground';
import { useStyles } from '../lib/useBrand';

interface Props {
  /** The APK version this phone has (the app.json "version"). Null in Expo Go and dev builds. */
  currentVersion?: string | null;
  open?: (url: string) => Promise<unknown>;
  now?: () => number;
  fetchImpl?: Parameters<typeof checkForApk>[2];
}

/**
 * A bar when a newer APK is out (an update that over-the-air updates can't
 * carry). Download opens the APK from the repo's Latest APK release in the
 * phone's downloads; open it from there and tap Install. Looks when the app
 * opens and when it comes back to the screen, at most every ten minutes.
 */
export function ApkUpdateBar({
  currentVersion = Updates.runtimeVersion,
  open = (url) => Linking.openURL(url),
  now = Date.now,
  fetchImpl = (url, init) => fetch(url, init),
}: Props) {
  const s = useStyles(makeStyles);
  const [found, setFound] = useState<Extract<ApkCheck, { status: 'update' }> | null>(null);
  const [hidden, setHidden] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastCheckAt = useRef<number | undefined>(undefined);
  const live = useRef(true);

  const look = useCallback(() => {
    if (!isCheckDue(lastCheckAt.current, now())) return;
    lastCheckAt.current = now();
    checkForApk(APK_MANIFEST_URL, currentVersion, fetchImpl).then((r) => {
      if (live.current && r.status === 'update') setFound(r);
    });
  }, [currentVersion, fetchImpl, now]);

  useEffect(() => {
    live.current = true;
    look();
    return () => {
      live.current = false;
    };
  }, [look]);

  useAppForeground(look);

  if (!found || hidden) return null;

  return (
    <View style={s.bar} testID="apk-update-bar" accessibilityRole="alert">
      <View style={{ flex: 1 }}>
        <Text style={s.title}>New app version {found.version}</Text>
        <Text style={s.body}>{failed ? "Couldn't open the download. Try again." : 'Download it, then open it and tap Install.'}</Text>
      </View>
      <Pressable
        style={[s.button, s.primary]}
        onPress={() => {
          setFailed(false);
          open(found.apkUrl).catch(() => live.current && setFailed(true));
        }}
        accessibilityRole="button"
        accessibilityLabel="Download the new app version"
        testID="apk-download"
      >
        <Text style={[s.buttonText, s.primaryText]}>Download</Text>
      </Pressable>
      <Pressable style={s.button} onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel="Download later" testID="apk-later">
        <Text style={s.buttonText}>Later</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.warnBg, borderTopWidth: 1, borderTopColor: c.line },
    title: { fontSize: 17, fontWeight: '800', color: c.text },
    body: { fontSize: 15, color: c.text },
    button: { minHeight: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center', backgroundColor: c.card },
    primary: { backgroundColor: c.accent, borderColor: c.accent },
    buttonText: { fontSize: 17, fontWeight: '800', color: c.text },
    primaryText: { color: c.onAccent },
  });
