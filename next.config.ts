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
};

export default nextConfig;
