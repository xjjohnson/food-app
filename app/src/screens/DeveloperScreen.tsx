import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { dbKindChanged, useDbKind } from '../components/Bands';
import { Body, Button, Card, Chip, ErrorText, Field, Row, Screen, Segments, SwitchRow, useUi } from '../components/ui';
import { BUILD_INFO, RELEASE, UPDATE_CHANNEL } from '../lib/appVersion';
import { dbId, dbLabel, DbTarget, hasSavedSecret, KnownDb, knownDatabases, OWNER_KEY, secretFor, setDbKind, switchDatabase, switchWarning } from '../lib/dbSwitch';
import { deviceSnapshots } from '../lib/dbSnapshots';
import { forceOldConnection, onDevFlags, pretendOffline, setForceOldConnection, rolePreview, setPretendOffline, setRolePreview, setWeakSignal, Signal, weakSignal } from '../lib/devFlags';
import { log, logText } from '../lib/log';
import { CheckReport, checkOdoo } from '../lib/odooCheck';
import { areaTotal, armCleanup, CleanupPreview, disarmCleanup, INSTALL_STEPS, nameMatches, readCleanup, runCleanup, summary } from '../lib/cleanup';
import { sendTestAlert, showLocalTest } from '../lib/push';
import { checkAndFetchOta } from '../lib/otaUpdate';
import { guessDb, OdooClient, OdooError } from '../lib/odoo';
import { latestNote } from '../lib/releaseNotes';
import { RoleId, ROLES } from '../lib/roles';
import { deviceSecrets } from '../lib/secrets';
import { doneCount, loadTicks, setTick, Ticks } from '../lib/testChecklist';
import { testNoteChange } from '../lib/testNote';
import { readBeta, setBeta } from '../lib/updateChannel';
import { useAddon } from '../lib/useAddon';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';

const why = (e: unknown) => (e instanceof OdooError || e instanceof Error ? e.message : String(e));

/* --------------------------------------------------------------- Database */

function DatabaseCard() {
  const odoo = useOdoo();
  const { client } = odoo;
  const { items } = useQueue();
  const kind = useDbKind();
  const [known, setKnown] = useState<KnownDb[]>([]);
  const [url, setUrl] = useState('');
  const [db, setDb] = useState('');
  const [login, setLogin] = useState(client?.session.login ?? odoo.saved?.login ?? '');
  const [secret, setSecret] = useState('');
  const [isTest, setIsTest] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    knownDatabases(AsyncStorage).then(setKnown);
  }, [client]);

  const mark = async (k: 'live' | 'test' | null) => {
    if (!client) return;
    await setDbKind(AsyncStorage, client.session, k);
    dbKindChanged();
  };

  /** Signs in to the other database first, so a wrong key or name changes nothing; then swaps the phone's data over. */
  const go = useCallback(
    async (to: DbTarget, key: string, test: boolean) => {
      setBusy(true);
      setError('');
      setDone('');
      try {
        await OdooClient.signIn((u, i) => fetch(u, i), to, key);
        const owner = await AsyncStorage.getItem(OWNER_KEY);
        const from = client ? { url: client.session.url, db: client.session.db, login: client.session.login } : null;
        if (owner !== dbId(to)) await switchDatabase({ storage: AsyncStorage, snapshots: deviceSnapshots(), secrets: deviceSecrets() }, from, to, key);
        await setDbKind(AsyncStorage, to, test ? 'test' : null);
        const ok = await odoo.signIn(to, key);
        dbKindChanged();
        setSecret('');
        setDone(ok ? `Now on ${dbLabel(to)}.` : 'Switched, but signing in failed. Try signing in again.');
        log.info('app', `switched database to ${dbLabel(to)}${test ? ' (test copy)' : ''}`);
      } catch (e) {
        setError(why(e));
      } finally {
        setBusy(false);
      }
    },
    [client, odoo],
  );

  const confirmGo = (to: DbTarget, key: string, test: boolean) => {
    if (!client) return go(to, key, test);
    const waiting = items.length ? `${items.length} ${items.length === 1 ? 'change' : 'changes'}` : '';
    Alert.alert(`Switch to ${dbLabel(to)}?`, switchWarning(waiting, client.session, to), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Switch', onPress: () => go(to, key, test) },
    ]);
  };

  const others = known.filter((k) => !client || k.id !== dbId(client.session));

  return (
    <Card title="Database" testID="dev-database">
      {client ? (
        <>
          <Row title="Attached to" value={dbLabel(client.session)} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label={kind === 'test' ? 'Test copy' : kind === 'live' ? 'Live database' : 'Not marked'} testID="db-kind" />
          </View>
          <Segments
            options={[
              { id: 'test', label: 'Test copy' },
              { id: 'live', label: 'Live' },
              { id: 'none', label: 'Not marked' },
            ]}
            value={kind ?? 'none'}
            onChange={(v) => mark(v === 'none' ? null : v)}
            testID="mark-db"
          />
          <Body muted>A test copy shows the orange TEST DATABASE band on every screen, and unlocks the test note below.</Body>
        </>
      ) : (
        <Body>Not signed in. Fill in the form below to attach this phone to a database.</Body>
      )}

      {others.length ? <Text style={{ fontWeight: '700' }}>Switch back to</Text> : null}
      {others.map((k) => (
        <Row
          key={k.id}
          title={dbLabel(k)}
          detail={k.login}
          onPress={async () => {
            const key = (await hasSavedSecret(deviceSecrets(), k)) ? await deviceSecrets().get(secretFor(k.id)) : null;
            if (key) confirmGo(k, key, false);
            else {
              setUrl(k.url);
              setDb(k.db);
              setLogin(k.login);
              setError('Type the API key for that database below.');
            }
          }}
          testID={`known-${k.db}`}
        />
      ))}

      <Text style={{ fontWeight: '700' }}>{client ? 'Switch database' : 'Attach to a database'}</Text>
      <Field label="Odoo address" value={url} onChangeText={(t) => { setUrl(t); if (!db) setDb(guessDb(t)); }} placeholder="test.food.example.com" keyboardType="url" testID="dev-url" />
      <Field label="Database" value={db} onChangeText={setDb} testID="dev-db" />
      <Field label="Email" value={login} onChangeText={setLogin} keyboardType="email-address" testID="dev-login" />
      <Field label="API key" value={secret} onChangeText={setSecret} secureTextEntry testID="dev-secret" />
      <SwitchRow title="This is a test copy" value={isTest} onChange={setIsTest} testID="dev-is-test" />
      <Body muted>The phone keeps each database’s data apart. Nothing saved for one database is ever sent to another. The key is kept in the phone’s keystore only.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {done ? <Body>{done}</Body> : null}
      <Button label={client ? 'Switch' : 'Attach and sign in'} busy={busy} disabled={!url || !db || !login || !secret} onPress={() => confirmGo({ url, db, login }, secret, isTest)} testID="dev-switch" />
    </Card>
  );
}

/* ------------------------------------------------------- Connection check */

function CheckCard() {
  const { client, offline } = useOdoo();
  const { mine } = useRoles();
  const s = useUi();
  const [report, setReport] = useState<CheckReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!client) return null;
  return (
    <Card title="Connection check" testID="dev-check">
      <Body muted>Reads what this Odoo has. It never installs an app or switches a setting; anything missing is for you to turn on in Odoo.</Body>
      {report ? (
        <>
          <Row title="Odoo" value={report.server} />
          <Row title="You" value={report.user} />
          {mine ? <Row title="Roles read from" value={mine.hasEmployee ? 'Your Employee tags' : mine.admin ? 'Odoo administrator' : mine.employeesApp ? 'No Employee for this login' : 'Employees not readable'} /> : null}
          {report.lines.map((l, i) => (
            <View key={l.label}>
              {l.group && l.group !== report.lines[i - 1]?.group ? <Text style={{ fontWeight: '700', marginTop: 8 }}>{l.group}</Text> : null}
              <Row title={`${l.ok ? '✓' : '✗'} ${l.label}`} detail={l.note} testID={`check-${l.label}`} />
            </View>
          ))}
          {report.lines.some((l) => !l.ok) ? <Body muted>{`${report.lines.filter((l) => !l.ok).length} to look at in Odoo.`}</Body> : <Body>Everything the app uses is there.</Body>}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label="Run the check"
        busy={busy}
        disabled={offline}
        onPress={async () => {
          setBusy(true);
          setError('');
          try {
            setReport(await checkOdoo(client));
          } catch (e) {
            setError(why(e));
          } finally {
            setBusy(false);
          }
        }}
        testID="run-check"
      />
      <Text style={s.muted}>{`Odoo ${client.session.serverVersion || 'version unknown'}`}</Text>
    </Card>
  );
}

/* -------------------------------------------------------- Testing switches */

function SwitchesCard() {
  const { mine } = useRoles();
  const conn = { mode: useOdoo().client?.mode ?? 'auto' };
  const [, tick] = useState(0);
  useEffect(() => onDevFlags(() => tick((n) => n + 1)), []);
  return (
    <Card title="Testing switches" testID="dev-switches">
      <Body muted>These change only what this phone does, and all switch off when the app restarts.</Body>
      <SwitchRow title="Pretend offline" detail="Every Odoo call fails as if there were no signal" value={pretendOffline()} onChange={setPretendOffline} testID="pretend-offline" />
      <SwitchRow
        title="Use the old connection"
        detail={`Talk to Odoo the old way (/jsonrpc) even if the new way (/json/2) works. Now using: ${forceOldConnection() || conn.mode === 'jsonrpc' ? 'old way' : conn.mode === 'json2' ? 'new way (/json/2)' : 'not decided yet'}.`}
        value={forceOldConnection()}
        onChange={setForceOldConnection}
        testID="old-connection"
      />
      <Text style={{ fontWeight: '700' }}>Signal</Text>
      <Segments<Signal>
        options={[
          { id: 'normal', label: 'Normal' },
          { id: 'slow', label: 'Slow (5 s)' },
          { id: 'flaky', label: 'Drops 1 in 4' },
        ]}
        value={weakSignal()}
        onChange={setWeakSignal}
        testID="signal"
      />
      {mine?.roles.owner ? (
        <>
          <Text style={{ fontWeight: '700' }}>Look at the app as</Text>
          <Segments<RoleId | 'me'>
            options={[{ id: 'me', label: 'Me' }, ...ROLES.map((r) => ({ id: r.id, label: r.label }))]}
            value={rolePreview() ?? 'me'}
            onChange={(v) => setRolePreview(v === 'me' ? null : v)}
            testID="preview"
          />
        </>
      ) : null}
    </Card>
  );
}

/* ------------------------------------------------------------------- Queue */

function QueueCard() {
  const { client } = useOdoo();
  const { items, sending, sendNow, save } = useQueue();
  const kind = useDbKind();
  const [msg, setMsg] = useState('');
  if (!client) return null;
  return (
    <Card title="Offline queue" testID="dev-queue">
      <Row title="Waiting to send" value={String(items.length)} testID="queue-count" />
      <Button label="Send now" kind="plain" busy={sending} disabled={!items.length} onPress={() => sendNow()} testID="dev-send-now" />
      {kind === 'test' ? (
        <>
          <Body muted>Adds a note on your own contact in Odoo through the queue. With Pretend offline on, it waits; turn it off and it sends by itself.</Body>
          <Button
            label="Send a test note"
            onPress={async () => {
              setMsg('');
              try {
                const r = await save(testNoteChange(client.session.partnerId));
                setMsg(r.status === 'saved' ? 'Sent to Odoo.' : 'No signal: kept in the queue.');
              } catch (e) {
                setMsg(`Odoo refused it: ${why(e)}`);
              }
            }}
            testID="test-note"
          />
        </>
      ) : (
        <Body muted>Mark this database as a test copy to send a test note.</Body>
      )}
      {msg ? <Body>{msg}</Body> : null}
    </Card>
  );
}

/* ------------------------------------------------------- Clean up test data */

/** Step 1 of push alerts: send a test alert to this phone through the add-on. */
function PushCard() {
  const { client } = useOdoo();
  const { has } = useAddon();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!client) return;
    setBusy(true);
    setMsg('');
    setMsg((await sendTestAlert(client)).message);
    setBusy(false);
  };
  return (
    <Card title="Push alerts" testID="dev-push">
      <Body muted>Sends a test alert to this phone. Odoo's FS Crew add-on sends it. Later, new orders will use the same way.</Body>
      {has('push') ? (
        <>
          <Button label="Send test alert" onPress={run} busy={busy} disabled={!client} testID="push-test" />
          <Button label="Show a test on this phone only" kind="plain" onPress={async () => setMsg((await showLocalTest()).message)} testID="push-local" />
        </>
      ) : (
        <Row title="Not available" detail="Needs the FS Crew add-on with push messages." testID="push-none" />
      )}
      {msg ? <Row title={msg} testID="push-result" /> : null}
    </Card>
  );
}

/** Owner only. Odoo's own addon does the deleting; this asks, shows counts, and asks twice. */
/** What the optional FS Crew add-on on this Odoo can do. Read only. */
function AddonCard() {
  const { status, has } = useAddon();
  return (
    <Card title="Add-on" testID="dev-addon">
      <Body muted>The optional FS Crew add-on in Odoo. The app works without it and uses a feature only when the add-on lists it.</Body>
      {status.present ? (
        <>
          <Row title="Add-on version" value={status.version || 'unknown'} testID="addon-version" />
          {status.tooNew ? <Body>This add-on needs a newer app. Its features are not used until the app is updated.</Body> : null}
          {status.restartPending ? <Body>The add-on is waiting for Odoo to restart to finish an update.</Body> : null}
          <Row title="Features on" value={String(status.features.length)} detail={status.features.join(', ') || 'None'} testID="addon-features" />
          <Row
            title="Helpers can read settings"
            value={has('food_settings') ? 'Yes' : 'No'}
            detail={has('food_settings') ? 'Payment accounts, cottage rules and nutrition text come through the add-on.' : 'Needs add-on 1.1.0 or newer. Until then only an Odoo admin sees those settings.'}
            testID="addon-settings"
          />
          <Row title="Roles" value="From Employee tags" detail="An Odoo administrator is always an Owner. The add-on is not asked who is an Owner." testID="addon-roles" />
          <Body muted>Anything else the add-on lists is not used by this app.</Body>
        </>
      ) : (
        <Row title="Not installed" detail="The app uses its own ways of saving." testID="addon-none" />
      )}
    </Card>
  );
}

function CleanupCard() {
  const { client } = useOdoo();
  const { mine } = useRoles();
  const { items, remove } = useQueue();
  const [info, setInfo] = useState<CleanupPreview | null>(null);
  const [missing, setMissing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setError('');
    try {
      const r = await readCleanup(client);
      setMissing(r === null);
      setInfo(r);
    } catch (e) {
      setError(why(e));
    } finally {
      setBusy(false);
    }
  }, [client]);

  if (!client || !mine?.roles.owner) return null;
  const db = client.session.db;
  const ok = nameMatches(typed, info?.database ?? db);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const arm = async () => {
    setBusy(true);
    setError('');
    try {
      await armCleanup(client, typed);
      await load();
    } catch (e) {
      setError(why(e));
    } finally {
      setBusy(false);
    }
  };

  const go = async () => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await runCleanup(client, AsyncStorage, chosen, typed);
      for (const q of items) await remove(q.id);
      log.warn('app', `cleaned up test data in ${db}: ${chosen.join(', ')}`);
      setDone('Done. Odoo cleaned these areas. This phone’s saved copies and waiting changes were cleared too.');
      setChosen([]);
      setTyped('');
      await load();
    } catch (e) {
      setError(why(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    Alert.alert(
      `Delete from ${db}?`,
      `${summary(info?.areas ?? [], chosen)}\n\nThis cannot be undone. Products, units, attributes, recipes, contacts and settings are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete for good', style: 'destructive', onPress: go },
      ],
    );

  return (
    <Card title="Clean up test data" testID="dev-cleanup">
      <Body muted>Deletes test sales, payments, stock and batches in Odoo. Back up first, and try it on a copy of the database before the real one.</Body>
      {!info && !missing ? <Button label="Check Odoo" kind="plain" busy={busy} onPress={load} testID="cleanup-check" /> : null}
      {missing ? (
        <>
          <Body>The cleanup addon is not installed on this Odoo.</Body>
          {INSTALL_STEPS.map((t, i) => (
            <Body key={t} muted>{`${i + 1}. ${t}`}</Body>
          ))}
          <Button label="Check again" kind="plain" busy={busy} onPress={load} testID="cleanup-recheck" />
        </>
      ) : null}
      {info ? (
        <>
          <Row title="Database" value={info.database} />
          {info.lastRun ? <Row title="Last clean-up" value={info.lastRun} /> : null}
          {info.areas.map((a) => (
            <SwitchRow
              key={a.id}
              title={a.label}
              detail={a.counts.map((x) => `${x.count} ${x.label.toLowerCase()}`).join(', ')}
              value={chosen.includes(a.id)}
              onChange={() => toggle(a.id)}
              disabled={!info.armed}
              testID={`cleanup-area-${a.id}`}
            />
          ))}
          <Button
            label="Pick everything"
            kind="plain"
            disabled={!info.armed}
            onPress={() => setChosen(info.areas.filter((a) => areaTotal(a) > 0).map((a) => a.id))}
            testID="cleanup-all"
          />
          <Field label={`Type the database name (${info.database}) to confirm`} value={typed} onChangeText={setTyped} testID="cleanup-typed" />
          {!info.armed ? (
            <>
              <Body muted>Cleanup mode is off. Turn it on to pick areas. It lasts 15 minutes and works for one clean-up.</Body>
              <Button label="Turn on cleanup mode" kind="danger" disabled={!ok} busy={busy} onPress={arm} testID="cleanup-arm" />
            </>
          ) : (
            <>
              <Body>{`Cleanup mode is on (${Math.max(1, Math.round(info.secondsLeft / 60))} min left). It turns off after one clean-up.`}</Body>
              <Button label="Delete the chosen areas" kind="danger" disabled={!ok || !chosen.length} busy={busy} onPress={confirm} testID="cleanup-run" />
              <Button
                label="Turn off cleanup mode"
                kind="plain"
                onPress={async () => {
                  await disarmCleanup(client).catch(() => undefined);
                  await load();
                }}
                testID="cleanup-disarm"
              />
            </>
          )}
          <Button label="Refresh counts" kind="plain" busy={busy} onPress={load} testID="cleanup-refresh" />
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {done ? <Body>{done}</Body> : null}
    </Card>
  );
}

/* ----------------------------------------------------------------- Updates */

function UpdatesCard() {
  const [beta, setBetaOn] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    readBeta().then(setBetaOn);
  }, []);
  return (
    <Card title="Updates" testID="dev-updates">
      <Body muted>{BUILD_INFO}</Body>
      <Row title="Channel" value={UPDATE_CHANNEL ?? 'none in this build'} />
      <SwitchRow
        title="Beta updates"
        detail="Get every merged change right away. Off: only what Justin sends to everyone."
        value={beta}
        onChange={async (on) => {
          const ok = await setBeta(on, Updates);
          if (ok) {
            setBetaOn(on);
            setMsg('Saved. Close and reopen the app to switch channel.');
          } else setMsg('This build can’t switch channel (development build, or no update address yet).');
        }}
        testID="beta-switch"
      />
      <Button
        label="Check for an update now"
        kind="plain"
        onPress={async () => {
          const r = await checkAndFetchOta(Updates);
          setMsg(r === 'ready' ? 'An update downloaded. Use Restart at the bottom.' : r === 'current' ? 'This is the newest update.' : r === 'off' ? 'Updates are off in this build.' : 'Couldn’t check. Try again with signal.');
        }}
        testID="check-update"
      />
      {msg ? <Body>{msg}</Body> : null}
    </Card>
  );
}

/* -------------------------------------------------------- What to test */

function TestListCard() {
  const note = latestNote(RELEASE);
  const [ticks, setTicks] = useState<Ticks>({});
  useEffect(() => {
    loadTicks(RELEASE).then(setTicks);
  }, []);
  if (!note) return null;
  return (
    <Card title={`What to test in ${note.release}`} testID="dev-test-list">
      {note.changes.map((c) => (
        <Body key={c}>{c}</Body>
      ))}
      <Body muted>{`${doneCount(ticks, note.test.length)} of ${note.test.length} passed`}</Body>
      {note.test.map((t, i) => (
        <View key={t} style={{ gap: 6 }}>
          <Body>{`${ticks[i] === 'pass' ? '✓' : ticks[i] === 'problem' ? '✗' : '○'} ${t}`}</Body>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button label="Works" kind={ticks[i] === 'pass' ? 'main' : 'plain'} onPress={() => setTick(RELEASE, i, 'pass').then(setTicks)} testID={`tick-pass-${i}`} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Problem" kind={ticks[i] === 'problem' ? 'danger' : 'plain'} onPress={() => setTick(RELEASE, i, 'problem').then(setTicks)} testID={`tick-problem-${i}`} />
            </View>
          </View>
        </View>
      ))}
    </Card>
  );
}

/* --------------------------------------------------------------------- Log */

function LogCard() {
  const [, tick] = useState(0);
  useEffect(() => log.subscribe(() => tick((n) => n + 1)), []);
  const [problems, setProblems] = useState(false);
  const all = log.all();
  const shownAll = problems ? all.filter((e) => e.level !== 'info') : all;
  const lines = shownAll.slice(-100).reverse();
  return (
    <Card title="Log" testID="dev-log">
      <Body muted>The screens opened, saves, and what Odoo answered, for the last 7 days. Quick reads that worked are left out. Keys and passwords are never written here.</Body>
      <SwitchRow title="Problems only" value={problems} onChange={setProblems} testID="log-problems" />
      <Button label={problems ? 'Share the problems' : 'Share the log'} kind="plain" onPress={() => Share.share({ message: logText(shownAll) }).catch(() => undefined)} testID="share-log" />
      {lines.map((e, i) => (
        <Body key={`${e.t}-${i}`} muted>{`${new Date(e.t).toLocaleTimeString()} ${e.level === 'info' ? '' : e.level.toUpperCase() + ' '}[${e.area}] ${e.msg}`}</Body>
      ))}
      <Button label="Clear the log" kind="plain" onPress={() => log.clear()} testID="clear-log" />
    </Card>
  );
}

/**
 * The test dashboard: which database the phone is on (and switching to the
 * test copy), a connection check, testing switches, the offline queue,
 * updates, the What to test list and the log. Reached from the sign-in
 * screen, from the owner's home screen, or by tapping the version on
 * Settings seven times.
 */
export function DeveloperScreen() {
  return (
    <Screen title="Developer" testID="developer-screen">
      <DatabaseCard />
      <CheckCard />
      <QueueCard />
      <SwitchesCard />
      <PushCard />
      <AddonCard />
      <CleanupCard />
      <UpdatesCard />
      <TestListCard />
      <LogCard />
    </Screen>
  );
}
