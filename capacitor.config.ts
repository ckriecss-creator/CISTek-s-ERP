const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config = {
  appId: 'com.cistek.erp',
  appName: 'CISTek ERP',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: true,
  },
  ...(serverUrl
    ? {
        server: {
          url: serverUrl,
          cleartext: serverUrl.startsWith('http://'),
        },
      }
    : {
        server: {
          androidScheme: 'https',
        },
      }),
};

export default config;
