import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingIncludes: {
    '/*': ['./drizzle/**/*'],
    '/api/resources/[asset]': [
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      './node_modules/tesseract.js/dist/worker.min.js',
      './node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
      './node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
      './node_modules/tesseract.js-core/tesseract-core.wasm.js',
      './node_modules/tesseract.js-core/tesseract-core-simd.wasm.js',
    ],
  },
  // The app serves payment and address data behind passkeys, so every response
  // gets the same baseline. `/api/health` stays reachable without a session.
  //
  // De scanner is de enige plek die de camera nodig heeft. Een blanket
  // `camera=()` zou hem stilzwijgend breken (de browser weigert dan zonder
  // prompt), dus de drie pagina's met een camera krijgen `camera=(self)` en de
  // rest houdt de camera dicht.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      ...['/scanner', '/gratis', '/generator'].map((source) => ({
        source,
        headers: [{ key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=()' }],
      })),
    ];
  },
};

export default nextConfig;
