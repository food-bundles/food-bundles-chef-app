// Narrows what the Android libraries add to the merged manifest (security hardening S5).
//
// - WRITE_EXTERNAL_STORAGE stays only for Android 9 and older (API 28): there, expo-image-picker needs
//   it to take a photo with the camera. Newer Android versions never see the permission.
// - expo-location declares two foreground services of type "location" for background tracking. The
//   app only reads the location while the delivery map is open (watchPositionAsync), so both
//   services are removed from the final manifest.
//
// The permissions the app never needs are listed in app.config.js under android.blockedPermissions.
const { AndroidConfig, withAndroidManifest } = require('@expo/config-plugins');

const WRITE_STORAGE = 'android.permission.WRITE_EXTERNAL_STORAGE';
const CAMERA_STORAGE_MAX_SDK = '28';

const UNUSED_SERVICES = [
  'expo.modules.location.services.LocationTaskService',
  'expo.modules.location.next.locationForegroundService.LocationForegroundService',
];

/**
 * Keep WRITE_EXTERNAL_STORAGE only up to Android 9, replacing the library's limit (Android 12).
 *
 * @param {import('@expo/config-plugins').AndroidConfig.Manifest.AndroidManifest} manifest
 */
function capWriteStorage(manifest) {
  const permissions = manifest.manifest['uses-permission'] ?? [];
  const entry = {
    'android:name': WRITE_STORAGE,
    'android:maxSdkVersion': CAMERA_STORAGE_MAX_SDK,
    'tools:replace': 'android:maxSdkVersion',
  };
  const existing = permissions.find((p) => p.$?.['android:name'] === WRITE_STORAGE);
  if (existing) {
    existing.$ = entry;
  } else {
    permissions.push({ $: entry });
  }
  manifest.manifest['uses-permission'] = permissions;
}

/**
 * Mark the unused library services for removal when the manifests are merged.
 *
 * @param {import('@expo/config-plugins').AndroidConfig.Manifest.AndroidManifest} manifest
 */
function removeUnusedServices(manifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const services = (application.service ?? []).filter(
    (s) => !UNUSED_SERVICES.includes(s.$?.['android:name']),
  );
  for (const name of UNUSED_SERVICES) {
    services.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  }
  application.service = services;
}

module.exports = function withAndroidPermissionLimits(config) {
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    capWriteStorage(cfg.modResults);
    removeUnusedServices(cfg.modResults);
    return cfg;
  });
};
