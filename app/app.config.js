// Adds build-time values on top of app.json.
//
// ANDROID_VERSION_CODE is set by the GitHub Actions APK build (the run number),
// so each APK has a higher version code than the last and installs over it.
// GITHUB_RUN_NUMBER is the fallback so an over-the-air update published from
// a workflow run records that run's number too.
//
// EAS_PROJECT_ID is the Expo project that carries over-the-air updates. It is
// a repo variable (Settings > Secrets and variables > Actions > Variables), not
// a secret, and not written in app.json, so the app has no update address
// until it is set. Without it the app still runs; it just never updates
// over the air (see app/README.md, "Over-the-air updates").
//
// RUNTIME_VERSION_OVERRIDE (set by the workflow's "Runtime version" box) sends
// an over-the-air update to phones whose APK is an older native version, such
// as 0.1.0, so they can get the bar that offers the new APK.
const fs = require('fs');
const path = require('path');
// Firebase key for Android push, written by the APK build from a repo secret.
const googleServices = fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined;

module.exports = ({ config }) => {
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId || '';
  return {
    ...config,
    ...(process.env.RUNTIME_VERSION_OVERRIDE ? { runtimeVersion: process.env.RUNTIME_VERSION_OVERRIDE } : {}),
    android: {
      ...config.android,
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
      versionCode: Number(process.env.ANDROID_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || 1),
    },
    updates: projectId ? { ...config.updates, url: `https://u.expo.dev/${projectId}` } : config.updates,
    extra: { ...config.extra, ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}) },
  };
};
