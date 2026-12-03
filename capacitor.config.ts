import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sabbogota.idiger',
  appName: 'SAB Monitor',
  webDir: 'dist',
  backgroundColor: '#000000',
  plugins: {
    // Routes fetch()/XHR through native HTTP so SAB / SIRE calls ignore CORS.
    CapacitorHttp: { enabled: true },
  },
};

export default config;
