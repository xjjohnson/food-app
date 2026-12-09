import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { Body, Button, Card, ErrorText } from '../components/ui';
import { keepPhoto } from '../lib/photoFiles';
import { extraImageChange, loadExtraImages, removeExtraImage, type ExtraImage } from '../lib/photos';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { CameraSheet } from './PhotosCard';

/**
 * More pictures for a product (Odoo's product gallery, shown on the website beside the main
 * picture). A new picture waits on the phone and goes through the queue; removing one needs
 * signal. Hidden when this Odoo has no product gallery.
 */
export function ExtraPictures({ templateId, name }: { templateId: number; name: string }) {
  const { client, offline } = useOdoo();
  const { save, items } = useQueue();
  const [pics, setPics] = useState<ExtraImage[] | null>(null);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');
  const waiting = items.filter((i) => i.step?.kind === 'extraimage' && (i.step as { templateId: number }).templateId === templateId).length;
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!client || offline) return;
    (async () => {
      if (!(await client.hasModel('product.image'))) {
        setPics(null);
        return;
      }
      setPics(await loadExtraImages(client, templateId));
    })().catch(() => undefined);
  }, [client, offline, templateId, waiting, reload]);

  if (!pics) return null;
  const add = async (uri: string) => {
    setCamera(false);
    setError('');
    try {
      await save(extraImageChange(templateId, await keepPhoto(uri), name));
    } catch (e) {
      setError(`Couldn’t keep the picture. ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const remove = (p: ExtraImage) =>
    Alert.alert('Remove this picture?', 'It is taken out of the product’s pictures in Odoo.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          if (!client) return;
          setError('');
          try {
            await removeExtraImage(client, p.id);
            setReload((n) => n + 1);
          } catch (e) {
            setError(`Odoo said no: ${e instanceof Error ? e.message : String(e)}`);
          }
        },
      },
    ]);
  return (
    <Card title="More pictures" testID="extra-pictures">
      <Body muted>Extra pictures for this product. They show on the online shop beside the main picture. Tap a picture to remove it.</Body>
      {pics.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {pics.map((p) => (
            <Pressable key={p.id} onPress={() => (offline ? undefined : remove(p))} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} testID={`extra-${p.id}`}>
              {p.data ? <Image source={{ uri: `data:image/png;base64,${p.data}` }} style={{ width: 72, height: 72, borderRadius: 10 }} resizeMode="cover" /> : <View style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#e3e0e8' }} />}
            </Pressable>
          ))}
        </View>
      ) : (
        <Body muted>No extra pictures yet.</Body>
      )}
      {waiting ? <Body muted>{`${waiting} ${waiting === 1 ? 'picture is' : 'pictures are'} saved on the phone, waiting for signal.`}</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button label="Add another picture" kind="plain" onPress={() => setCamera(true)} testID="extra-add" />
      {camera ? <CameraSheet onTaken={add} onClose={() => setCamera(false)} /> : null}
    </Card>
  );
}
