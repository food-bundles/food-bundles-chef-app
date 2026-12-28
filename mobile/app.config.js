// Dynamic Expo config — reads env vars so no server address is ever hardcoded.
// EAS builds get the addresses from eas.json (development, preview) or from the EAS production
// environment (production). For local dev, set them in your .env file (never uploaded to EAS).
const { assertReleaseConfig } = require('./config/release-env');

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';
// Food Bundles backend (orders, catalog). Not EXPO_PUBLIC_, so it is read here at build time
// and passed through `extra`.
const fbApiBaseUrl = process.env.EXPO_FB_BACKEND_API_BASE_URL ?? '';
// Shown in the one-time AI privacy notice and in Settings; the link is hidden when empty.
const privacyPolicyUrl = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL ?? '';

// A production build stops here if any address is missing, not https, or a test or local address.
assertReleaseConfig(process.env, { apiBaseUrl, fbApiBaseUrl, privacyPolicyUrl });

/** @type {import('expo/config').ExpoConfig} */
module.exports = {
  expo: {
    name: 'Menu_du__Jour',
    slug: 'menu-du-jour',
    // Store build numbers: 1.0.0 shipped as Android versionCode 1 (safety report). eas.json uses
    // appVersionSource "local", so raise versionCode and buildNumber here for every store upload.
    version: '1.0.1',
    scheme: 'chef',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.foodbundles.chefapp',
      buildNumber: '2',
    },
    newArchEnabled: true,
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#FFFFFF',
      },
      package: 'com.foodbundles.chefapp',
      versionCode: 2,
      // This file replaces app.json entirely, so the keyboard mode must live here.
      softwareKeyboardLayoutMode: 'resize',
      usesCleartextTraffic: true,
      // Each permission has a feature behind it: camera (delivery and dish photos), microphone
      // (voice input to the assistant), location (delivery map, only while it is open).
      permissions: [
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
        'android.permission.MODIFY_AUDIO_SETTINGS',
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
      ],
      // Removed from the final manifest even when a library or the template adds them. The gallery
      // uses the system photo picker, which needs no storage permission; nothing draws over other
      // apps; nothing runs in the background. WRITE_EXTERNAL_STORAGE is kept for Android 9 and
      // older only (camera photos there), see plugins/withAndroidPermissionLimits.js.
      blockedPermissions: [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
        'android.permission.FOREGROUND_SERVICE',
        'android.permission.FOREGROUND_SERVICE_LOCATION',
        'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
        'android.permission.FOREGROUND_SERVICE_MICROPHONE',
      ],
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      [
        'expo-camera',
        {
          cameraPermission:
            'Allow Menu_du__Jour to use the camera to photograph deliveries, dishes, menus and your kitchen.',
        },
      ],
      [
        'expo-splash-screen',
        {
          image: './assets/splash.png',
          resizeMode: 'contain',
          imageWidth: 200,
          backgroundColor: '#FFFFFF',
          dark: { image: './assets/splash.png', backgroundColor: '#0B0F0C' },
        },
      ],
      'expo-sqlite',
      [
        'expo-image-picker',
        {
          photosPermission:
            'Allow Menu_du__Jour to use your photos to add pictures of deliveries, dishes, menus and your kitchen.',
          cameraPermission:
            'Allow Menu_du__Jour to use the camera to photograph deliveries, dishes, menus and your kitchen.',
        },
      ],
      './plugins/withExpoModulesProguard',
      './plugins/withAndroidPermissionLimits',
      'expo-sharing',
      'expo-web-browser',
      [
        'expo-audio',
        {
          microphonePermission:
            'Allow Menu_du__Jour to use the microphone so you can talk to the kitchen assistant instead of typing.',
          // Voice input records only while the screen is open; no audio plays in the background.
          enableBackgroundPlayback: false,
          enableBackgroundRecording: false,
        },
      ],
      'expo-localization',
      [
        'expo-location',
        {
          // Only "while using the app": the delivery map reads the location while it is open.
          locationAlwaysAndWhenInUsePermission: false,
          locationAlwaysPermission: false,
          locationWhenInUsePermission:
            'Allow Menu_du__Jour to access your location to show the delivery on the map.',
          motionUsagePermission: false,
          isIosBackgroundLocationEnabled: false,
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: false,
        },
      ],
      [
        'expo-local-authentication',
        {
          faceIDPermission: 'Allow Menu_du__Jour to use Face ID to unlock the app.',
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      eas: {
        projectId: '62756596-cb80-445a-b10c-95ed08f8ba15',
      },
      router: {
        asyncRoutes: {
          web: true,
        },
      },
      // Injected from EXPO_PUBLIC_API_BASE_URL at build time — never hardcode a URL here.
      apiBaseUrl,
      // Injected from EXPO_FB_BACKEND_API_BASE_URL; empty = Food Bundles not configured.
      fbApiBaseUrl,
      // From EXPO_PUBLIC_PRIVACY_POLICY_URL; empty = link hidden (not allowed in production).
      privacyPolicyUrl,
    },
    owner: 'devapp12',
  },
};
