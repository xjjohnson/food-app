import { OdooClient } from '../lib/odoo';
import { extraImageChange, loadExtraImages, removeExtraImage, runExtraImage } from '../lib/photos';
import { runStep } from '../lib/purchaseSteps';
import { bakery, URL } from '../testing/fakeOdoo';

async function setup() {
  const f = bakery();
  const id = f.odoo.create('product.template', { name: 'Grape jelly', list_price: 8, sale_ok: true });
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key');
  const { keepPhoto } = require('../lib/photoFiles');
  return { ...f, id, c, keepPhoto };
}

describe('extra product pictures', () => {
  test('a new picture is a queued step with its own name, and the file path only (no picture data)', async () => {
    const { id } = await setup();
    const ch = extraImageChange(id, 'file:///a.jpg', 'Grape jelly', 1700000000000);
    expect(ch.step).toMatchObject({ kind: 'extraimage', templateId: id, uri: 'file:///a.jpg', name: expect.stringMatching(/^Picture 2023-/) });
    expect(JSON.stringify(ch)).not.toContain('base64');
  });

  test('running it adds one gallery picture to the product, once, even if sent twice', async () => {
    const { odoo, c, id, keepPhoto } = await setup();
    const kept = await keepPhoto('camera.jpg');
    const ch = extraImageChange(id, kept, 'Grape jelly');
    await runStep(c, ch.step!);
    expect(odoo.tables['product.image']).toHaveLength(1);
    expect(odoo.tables['product.image']![0]).toMatchObject({ product_tmpl_id: id, name: (ch.step as { name: string }).name });
    expect(JSON.stringify(odoo.tables['product.image']![0])).toContain('image_1920');
    // Sent again after the first answer was lost: the picture is already there.
    await runExtraImage(c, { ...(ch.step as { templateId: number; name: string }), uri: kept });
    expect(odoo.tables['product.image']).toHaveLength(1);
  });

  test('lists the gallery and can remove one picture', async () => {
    const { odoo, c, id } = await setup();
    odoo.create('product.image', { name: 'One', product_tmpl_id: id, image_128: 'AAA' });
    const two = odoo.create('product.image', { name: 'Two', product_tmpl_id: id, image_128: 'BBB' });
    expect((await loadExtraImages(c, id)).map((p) => p.name)).toEqual(['One', 'Two']);
    await removeExtraImage(c, two);
    expect((await loadExtraImages(c, id)).map((p) => p.name)).toEqual(['One']);
  });
});
