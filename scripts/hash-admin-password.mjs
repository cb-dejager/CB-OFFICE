// Maakt een ADMIN_PASSWORD_HASH-waarde voor de printkamer (scrypt, salt:hash).
// Gebruik: npm run admin:hash -- "<wachtwoord>"   (of het wachtwoord via stdin)
// Het wachtwoord komt niet in de shell-geschiedenis als je stdin gebruikt.
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

let password = process.argv[2];
if (!password && !process.stdin.isTTY) password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
if (!password) {
  console.error('Gebruik: npm run admin:hash -- "<wachtwoord>"  (of: echo "<wachtwoord>" | npm run admin:hash)');
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
console.log(`${salt}:${scryptSync(password, salt, 64).toString('hex')}`);
