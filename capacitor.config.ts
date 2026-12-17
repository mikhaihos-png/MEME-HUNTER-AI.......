import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.asralsiyada.game',
  appName: 'عصر السيادة',
  webDir: 'dist',
  server: {
    // Use http scheme so the packaged APK can reach local hotspot/LAN ws:// servers
    // as well as remote wss:// HTTPS servers without mixed-content blocking.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    backgroundColor: '#0d141f',
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
