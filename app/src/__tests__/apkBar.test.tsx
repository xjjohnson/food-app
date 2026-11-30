import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ApkUpdateBar } from '../components/ApkUpdateBar';

const manifest = (version: string) =>
  jest.fn(async () => ({ ok: true, json: async () => ({ version, apkUrl: 'https://example.com/food-app.apk' }) }));
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => undefined);
};

describe('new APK bar', () => {
  test('shows when a newer APK is out, and Download opens the link', async () => {
    const open = jest.fn(async () => undefined);
    await render(<ApkUpdateBar currentVersion="0.1.0" fetchImpl={manifest('0.1.1')} open={open} />);
    await settle();
    expect(screen.getByText('New app version 0.1.1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('apk-download'));
    expect(open).toHaveBeenCalledWith('https://example.com/food-app.apk');
    await fireEvent.press(screen.getByTestId('apk-later'));
    expect(screen.queryByTestId('apk-update-bar')).toBeNull();
  });

  test('stays hidden when the phone is current, or has no version (dev build)', async () => {
    await render(<ApkUpdateBar currentVersion="0.1.1" fetchImpl={manifest('0.1.1')} />);
    await render(<ApkUpdateBar currentVersion={null} fetchImpl={manifest('9.9.9')} />);
    await settle();
    expect(screen.queryByTestId('apk-update-bar')).toBeNull();
  });
});
