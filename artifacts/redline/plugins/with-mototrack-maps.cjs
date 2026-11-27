const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
// Keep app.json static; the secret is consumed only by the Android native build.
module.exports = function withMotoTrackMaps(config) {
  return withAndroidManifest(config, async result => {
    const key = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
    if (!key) throw new Error('Android maps need GOOGLE_MAPS_ANDROID_API_KEY at native build time. Enable Maps SDK for Android and restrict the key to this app package and signing certificate.');
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      AndroidConfig.Manifest.getMainApplicationOrThrow(result.modResults),
      'com.google.android.geo.API_KEY', key,
    );
    return result;
  });
};
