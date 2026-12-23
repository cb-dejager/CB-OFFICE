import { createHash, timingSafeEqual } from "node:crypto";

export const MIN_API_KEY_LENGTH = 32;

export function validApiKey(header: string | null, expected = process.env.MAIL_API_KEY): boolean {
  if (!expected || expected.length < MIN_API_KEY_LENGTH || !header?.startsWith("Bearer ")) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header.slice(7)), digest(expected));
}
