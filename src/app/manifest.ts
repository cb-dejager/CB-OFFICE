import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CollaBrains Office',
    short_name: 'Office',
    description: 'Brieven schrijven, scannen, ondertekenen en versturen in NL en DE.',
    start_url: '/',
    display: 'standalone',
    background_color: '#090912',
    theme_color: '#090912',
    lang: 'nl',
    icons: [
      { src: '/logo/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/logo/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/logo/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
