import { useEffect, useState } from 'react';
import { Body, Card, ErrorText, Row } from '../components/ui';
import { loadHistory, type HistoryLine } from '../lib/history';
import { useOdoo } from '../lib/useOdoo';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Who changed what and when, for a record page. */
export function HistoryCard({ model, id }: { model: string; id: number }) {
  const { client, offline } = useOdoo();
  const [lines, setLines] = useState<HistoryLine[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!client || offline) return;
    loadHistory(client, model, id).then(setLines).catch((e) => setError(`Couldn’t read the history. ${why(e)}`));
  }, [client, offline, model, id]);
  return (
    <Card title="Changes" testID="history-card">
      {offline ? <Body muted>No signal. The history comes from Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {lines && !lines.length ? <Body>Nothing recorded yet.</Body> : null}
      {(lines ?? []).map((l) => (
        <Row key={l.id} title={l.text} detail={[l.date.slice(0, 16), l.who].filter(Boolean).join(' · ')} />
      ))}
    </Card>
  );
}
