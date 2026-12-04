/**
 * Photos on a record (a batch, a delivery, a product): saved in Odoo as attachments, so
 * they show in Odoo on the record too. The picture waits as a file on the phone and goes
 * through the offline queue as a `photo` step. Sent twice it is saved once, because every
 * photo has its own file name.
 *
 * Kept free of React; the client is passed in.
 */
import { addonHas, newRequestId } from './addon';
import { dropPhoto, readPhoto } from './photoFiles';

/** Records whose photo here is an attachment even though the add-on would make it the main picture: keep those as they are. */
const HAS_MAIN_PICTURE = ['product.template', 'product.product', 'res.partner'];
import type { NewChange } from './queue';
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export interface Photo {
  id: number;
  name: string;
  when: string;
  /** What the photo is about, from its file name ("Delivery proof"). */
  about: string;
  /** Picture as base64 text, for showing it. */
  data: string;
}

/** What a photo is for. The word goes in the file name so the timeline can say it. */
export const PHOTO_KINDS = ['Photo', 'Delivery proof', 'Batch photo', 'Receipt'] as const;

export function photoChange(model: string, resId: number, about: string, uri: string, recordName: string, now = Date.now()): NewChange {
  const name = `${about} ${new Date(now).toISOString().slice(0, 19).replace('T', ' ')} ${now.toString(36)}.jpg`;
  return {
    label: `${about} on ${recordName}`,
    model,
    method: 'message_post',
    args: [],
    step: { kind: 'photo', model, resId, name, uri, ...(addonHas('food_set_photo') && !HAS_MAIN_PICTURE.includes(model) ? { via: 'addon' as const } : {}) },
  };
}

/** Puts the saved picture on the record as an attachment, once. A missing file with no copy in Odoo is an error. */
export async function runPhoto(c: Client, s: { model: string; resId: number; name: string; uri: string; via?: 'addon' }): Promise<void> {
  if (s.via === 'addon') {
    const pic = await readPhoto(s.uri);
    if (!pic) throw new Error('The photo file is no longer on this phone, so it could not be sent. Take it again.');
    await c.call('fs_crew.food.actions', 'food_set_photo', [s.model, s.resId, s.name, pic], { request_id: `photo-${s.name}` });
    await dropPhoto(s.uri);
    return;
  }
  const have = (await c.call('ir.attachment', 'search', [[['res_model', '=', s.model], ['res_id', '=', s.resId], ['name', '=', s.name]]], { limit: 1 })) as number[];
  if (have.length) {
    await dropPhoto(s.uri);
    return;
  }
  const data = await readPhoto(s.uri);
  if (!data) throw new Error('The photo file is no longer on this phone, so it could not be sent. Take it again.');
  await c.call('ir.attachment', 'create', [{ name: s.name, res_model: s.model, res_id: s.resId, type: 'binary', mimetype: 'image/jpeg', datas: data }], {});
  await dropPhoto(s.uri);
}

/** A new picture for a product. The file waits on the phone; only its path goes in the queue. */
export function productImageChange(templateId: number, uri: string, productName: string): NewChange {
  return {
    label: `Photo of ${productName}`,
    model: 'product.template',
    method: 'write',
    args: [],
    step: { kind: 'productimage', templateId, uri, ...(addonHas('food_set_photo') ? { via: 'addon' as const, requestId: newRequestId() } : {}) },
  };
}

/** Sets the product's own picture in Odoo. Writing the same picture twice changes nothing. */
export async function runProductImage(c: Client, s: { templateId: number; uri: string; via?: 'addon'; requestId?: string }): Promise<void> {
  const data = await readPhoto(s.uri);
  if (!data) throw new Error('The photo file is no longer on this phone, so it could not be sent. Take it again.');
  if (s.via === 'addon') {
    await c.call('fs_crew.food.actions', 'food_set_photo', ['product.template', s.templateId, 'product.jpg', data], { request_id: s.requestId });
    await dropPhoto(s.uri);
    return;
  }
  await c.call('product.template', 'write', [[s.templateId], { image_1920: data }], {});
  await dropPhoto(s.uri);
}

/** The product's picture, small, as base64 text; '' when it has none. */
export async function loadProductImage(c: Client, templateId: number): Promise<string> {
  const [r] = (await c.call('product.template', 'read', [[templateId]], { fields: ['image_256'] })) as Record<string, unknown>[];
  return typeof r?.image_256 === 'string' ? r.image_256 : '';
}

const aboutOf =(name: string) => PHOTO_KINDS.find((k) => name.startsWith(k)) ?? 'Photo';

/** The record's photos, newest first (at most 12, to keep it light). */
export async function loadPhotos(c: Client, model: string, resId: number): Promise<Photo[]> {
  const rows = (await c.call('ir.attachment', 'search_read', [[['res_model', '=', model], ['res_id', '=', resId], ['mimetype', 'like', 'image/']]], { fields: ['name', 'create_date', 'datas'], order: 'id desc', limit: 12 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), when: typeof r.create_date === 'string' ? r.create_date.slice(0, 16) : '', about: aboutOf(String(r.name)), data: typeof r.datas === 'string' ? r.datas : '' }));
}
