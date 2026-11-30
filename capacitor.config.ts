import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Identificador de la app en Android. Cambiarlo después de publicar crea una app distinta (la anterior no se actualiza).
  appId: 'es.spcam.app',
  appName: 'GeoCampo',
  webDir: 'dist/tecnico',
  android: {
    // Imprescindible para el seguimiento GPS en segundo plano: evita que las
    // actualizaciones se detengan a los 5 minutos (doc del plugin).
    useLegacyBridge: true,
  },
};

export default config;
