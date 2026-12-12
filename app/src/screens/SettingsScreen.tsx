import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, ToastAndroid } from 'react-native';
import { Body, Button, Card, ErrorText, Row, Screen, Segments, SwitchRow, useUi } from '../components/ui';
import { Appearance3, APPEARANCES, loadAppearance, saveAppearance } from '../lib/appearance';
import { checkAndFetchOta, type OtaCheck } from '../lib/otaUpdate';
import { BUILD_INFO, SHORT_VERSION, UPDATE_CHANNEL } from '../lib/appVersion';
import { dbLabel } from '../lib/dbSwitch';
import { pushEnabled, registerThisPhone, setPushEnabled, unregisterThisPhone } from '../lib/push';
import { roleNames } from '../lib/roles';
import { useAddon } from '../lib/useAddon';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';

/** Who is signed in, their roles, the version, and signing out. Seven taps on the version (owner only) open the Developer screen. */
export function SettingsScreen() {
  const { client, signOut, offline } = useOdoo();
  const { roles, mine, reload, loading, error: rolesError } = useRoles();
  const { items } = useQueue();
  const s = useUi();
  const taps = useRef(0);
  const { has } = useAddon();
  const [alerts, setAlerts] = useState(true);
  useEffect(() => {
    pushEnabled().then(setAlerts);
  }, []);
  const [look, setLook] = useState<Appearance3>('phone');
  const [upd, setUpd] = useState<OtaCheck | 'looking' | ''>('');
  useEffect(() => {
    loadAppearance().then(setLook);
  }, []);

  return (
    <Screen title="Settings" testID="settings-screen">
      <Card title="You">
        <Row title="Name" value={client?.session.name ?? ''} />
        <Row title="Login" value={client?.session.login ?? ''} />
        <Row title="Database" value={client ? dbLabel(client.session) : ''} />
        <Row title="Roles" value={roleNames(roles) || 'None yet'} testID="settings-roles" />
        {mine?.admin ? <Body muted>You are an Odoo administrator, so you are always Owner.</Body> : null}
        {rolesError ? <ErrorText>{rolesError}</ErrorText> : null}
        <Button label="Read my roles again" kind="plain" busy={loading} disabled={offline} onPress={() => reload()} testID="reload-roles" />
      </Card>
      <Card title="Look" testID="look-card">
        <Body muted>Light, dark, or follow your phone. This is kept on this phone only.</Body>
        <Segments
          options={APPEARANCES}
          value={look}
          onChange={(v) => {
            setLook(v);
            saveAppearance(v);
          }}
          testID="look-seg"
        />
      </Card>
      {has('push') ? (
        <Card title="Alerts" testID="alerts-card">
          <SwitchRow
            title="Alerts on this phone"
            detail="New orders and other news from Odoo."
            value={alerts}
            onChange={(on) => {
              setAlerts(on);
              void setPushEnabled(on);
              if (client) void (on ? registerThisPhone(client) : unregisterThisPhone(client));
            }}
            testID="alerts-switch"
          />
        </Card>
      ) : null}
      <Card title="App">
        <Pressable
          onPress={() => {
            taps.current += 1;
            if (taps.current >= 7 && roles.owner) {
              taps.current = 0;
              if (Platform.OS === 'android') ToastAndroid.show('Developer options on', ToastAndroid.SHORT);
              router.push('/developer');
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Version"
          testID="version-line"
        >
          <Text style={s.rowTitle}>{SHORT_VERSION}</Text>
          <Text style={s.muted}>{BUILD_INFO}</Text>
          <Text style={s.muted}>{`Updates: ${UPDATE_CHANNEL ?? 'not in this build'}`}</Text>
        </Pressable>
        <Button
          label="Check for an update"
          kind="plain"
          busy={upd === 'looking'}
          disabled={offline}
          testID="check-update-settings"
          onPress={async () => {
            setUpd('looking');
            setUpd(await checkAndFetchOta(Updates));
          }}
        />
        {upd === 'ready' ? <Body>An update downloaded. Restart to use it.</Body> : null}
        {upd === 'current' ? <Body>This is the newest update for {UPDATE_CHANNEL ?? 'this build'}.</Body> : null}
        {upd === 'off' ? <Body>Updates are off in this build.</Body> : null}
        {upd === 'unknown' ? <Body>Couldn’t check. Try again with signal.</Body> : null}
        {upd === 'ready' ? <Button label="Restart now" onPress={() => Updates.reloadAsync().catch(() => setUpd('unknown'))} testID="restart-settings" /> : null}
      </Card>
      <Card title="Sign out">
        {items.length ? <Body>{`${items.length} ${items.length === 1 ? 'change hasn’t' : 'changes haven’t'} reached Odoo yet. They stay on this phone and send after you sign in again.`}</Body> : null}
        <Button
          label="Sign out"
          kind="danger"
          onPress={async () => {
            // Take this phone off the alert list first, so the next person on it gets nothing meant for you.
            if (client && has('push') && !offline) await Promise.race([unregisterThisPhone(client), new Promise((r) => setTimeout(r, 3000))]);
            signOut();
            router.replace('/');
          }}
          testID="sign-out"
        />
      </Card>
    </Screen>
  );
}
