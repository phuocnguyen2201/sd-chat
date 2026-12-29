const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

// Android 14+ samples some app starts with GWP-ASan. Its stack walk runs off the
// end of Hermes' own stack and crashes the app (SIGSEGV in libhermesvm).
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$['android:gwpAsanMode'] = 'never';
    return c;
  });
