import { pushProblem, sendTestAlert } from '../lib/push';

jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getDevicePushTokenAsync: jest.fn(),
  AndroidImportance: { HIGH: 4 },
}));

const ok = async () => ({ ok: true as const, token: 'fcm-token' });

describe('sendTestAlert', () => {
  it('registers the phone, then asks the add-on to send a test', async () => {
    const calls: string[] = [];
    const c = { call: jest.fn(async (m: string, f: string) => (calls.push(`${m}.${f}`), f === 'send_test' ? 1 : { id: 1 })) };
    const r = await sendTestAlert(c as never, ok);
    expect(calls).toEqual(['fs_crew.push.device.fs_crew_register_device', 'fs_crew.push.send_test']);
    expect((c.call.mock.calls[0] as unknown[])[2]).toEqual(['fcm-token', expect.anything(), 'food']);
    expect(r.ok).toBe(true);
  });
  it('says so when no phone was reached', async () => {
    const c = { call: jest.fn(async (_m: string, f: string) => (f === 'send_test' ? 0 : { id: 1 })) };
    expect((await sendTestAlert(c as never, ok)).ok).toBe(false);
  });
  it('stops with a plain message when there is no token', async () => {
    const c = { call: jest.fn() };
    const r = await sendTestAlert(c as never, async () => ({ ok: false, message: 'Notifications are off.' }));
    expect(r).toEqual({ ok: false, message: 'Notifications are off.' });
    expect(c.call).not.toHaveBeenCalled();
  });
  it('turns Odoo refusals into plain words', () => {
    expect(pushProblem(new Error('Save the Firebase key first.'))).toMatch(/Firebase key/);
    expect(pushProblem(new Error('Only an Odoo administrator can do this.'))).toMatch(/administrator/);
  });
});
