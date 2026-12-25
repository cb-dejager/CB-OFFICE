#!/usr/bin/env node
/**
 * CI Release Gate: fails if `src/config/company.ts` still contains `PLACEHOLDER`
 * values before going live with the registered German UG (haftungsbeschränkt).
 * Pass `--allow-placeholder` only for pre-registration staging checks.
 */
import fs from "node:fs";
import path from "node:path";

const target = path.resolve(process.cwd(), "src/config/company.ts");
const allow = process.argv.includes("--allow-placeholder");

if (!fs.existsSync(target)) {
  console.error("FAIL: src/config/company.ts is missing.");
  process.exit(1);
}

const content = fs.readFileSync(target, "utf8");
const matches = content.match(/\[PLACEHOLDER:[^\]]*\]/g) ?? [];

if (matches.length === 0) {
  console.log("OK: No UG registration placeholders remain in src/config/company.ts.");
  process.exit(0);
}

const message = `Found ${matches.length} UG placeholder(s) in src/config/company.ts:\n${matches.map((m) => `  - ${m}`).join("\n")}`;
if (allow) {
  console.warn(`WARN (--allow-placeholder): ${message}`);
  process.exit(0);
}

console.error(`FAIL (launch gate): ${message}\nFill these fields after UG registration before deploying production.`);
process.exit(1);
