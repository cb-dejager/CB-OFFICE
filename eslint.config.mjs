import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Flat config from eslint-config-next (Next 16 / ESLint 9); legacy .eslintrc is not used.
  ...nextCoreWebVitals,
  globalIgnores([".reference/**", "test-results/**", ".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
