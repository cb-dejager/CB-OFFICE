import { describe, expect, it } from 'vitest';
import { newUserHandle, publicUser, validEmail } from '@/lib/webauthn';
import { validateHandle } from '@/lib/inbox';

describe('validEmail', () => {
  it('accepts a plain address', () => {
    expect(validEmail('j.jansen@example.nl')).toBe(true);
    expect(validEmail('a@b.co')).toBe(true);
  });

  it('rejects malformed, oversized and non-string input', () => {
    expect(validEmail('jansen@example')).toBe(false);
    expect(validEmail('j jansen@example.nl')).toBe(false);
    expect(validEmail('jansen@example .nl')).toBe(false);
    expect(validEmail(`${'a'.repeat(250)}@example.nl`)).toBe(false);
    expect(validEmail(null)).toBe(false);
    expect(validEmail(42)).toBe(false);
  });
});

describe('publicUser', () => {
  it('never leaks more than id, email and display name', () => {
    expect(
      publicUser({ id: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6', email: 'j@example.nl', name: 'Jansen' }),
    ).toEqual({ id: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6', email: 'j@example.nl', name: 'Jansen' });
  });

  it('falls back to the local part of the address when there is no name', () => {
    expect(publicUser({ id: 'x', email: 'jansen@example.nl', name: null }).name).toBe('jansen');
    expect(publicUser({ id: 'x', email: 'jansen@example.nl', name: '' }).name).toBe('jansen');
  });
});

describe('newUserHandle', () => {
  it('mints a UUID and the matching 16-byte WebAuthn user handle', () => {
    const handle = newUserHandle();
    expect(handle.id).toMatch(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    expect(handle.bytes).toBeInstanceOf(Uint8Array);
    expect(handle.bytes).toHaveLength(16);
    expect(Buffer.from(handle.bytes).toString('hex')).toBe(handle.id.replaceAll('-', ''));
  });

  it('does not repeat', () => {
    expect(newUserHandle().id).not.toBe(newUserHandle().id);
  });
});

describe('validateHandle', () => {
  it('accepts a short lowercase handle', () => {
    expect(validateHandle('ab')).toEqual({ handle: 'ab', verdict: 'ok' });
    expect(validateHandle('  Post12 ')).toEqual({ handle: 'post12', verdict: 'ok' });
  });

  it('rejects handles that are too long or contain anything but a-z0-9', () => {
    expect(validateHandle('abcdef')).toEqual({ handle: 'abcdef', verdict: 'ok' });
    expect(validateHandle('abcdefg').verdict).toBe('invalid');
    expect(validateHandle('a b').verdict).toBe('invalid');
    expect(validateHandle('a-b').verdict).toBe('invalid');
    expect(validateHandle('').verdict).toBe('invalid');
  });

  it('reserves operator and infrastructure mailboxes', () => {
    for (const handle of ['admin', 'post', 'abuse', 'print', 'legal']) {
      expect(validateHandle(handle), handle).toEqual({ handle, verdict: 'reserved' });
    }
  });

  it('rejects long reserved words on length before the reserved list', () => {
    for (const handle of ['postmaster', 'support', 'webmaster']) {
      expect(validateHandle(handle), handle).toEqual({ handle, verdict: 'invalid' });
    }
  });
});
