import { afterEach, describe, expect, it } from 'vitest';
import {
  BRAINI_NAME,
  REPLY_ADDRESS,
  SENDER_ADDRESS,
  mailEnvelope,
  mailFromAddress,
  mailReplyTo,
  mailSenderName,
} from '@/lib/mailer';
import { customerMail } from '@/lib/customer-mail';

const KEYS = ['MAIL_FROM', 'MAIL_SENDER_NAME', 'MAIL_REPLY_TO'] as const;
afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

const order = {
  id: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6',
  number: 'CBO-ABC123',
  country: 'NL',
  locale: 'nl' as const,
  amount: 174,
  tracking: null,
  name: 'Jan Jansen',
};
const origin = 'https://office.example.nl';

describe('de afzender van klantmails', () => {
  it('heet Braini en gebruikt voorlopig support@ als adres', () => {
    expect(SENDER_ADDRESS).toBe('support@collabrains.nl');
    expect(mailFromAddress()).toBe(SENDER_ADDRESS);
    expect(mailSenderName()).toBe(BRAINI_NAME);
    expect(mailReplyTo()).toBe(REPLY_ADDRESS);
    expect(mailEnvelope()).toEqual({
      from: { name: 'Braini van CollaBrains', address: 'support@collabrains.nl' },
      replyTo: { name: 'CollaBrains support', address: 'support@collabrains.nl' },
    });
  });

  it('schakelt naar braini@ zodra die mailbox er is', () => {
    process.env.MAIL_FROM = 'braini@collabrains.nl';
    process.env.MAIL_REPLY_TO = 'office@collabrains.nl';
    expect(mailEnvelope()).toEqual({
      from: { name: 'Braini van CollaBrains', address: 'braini@collabrains.nl' },
      replyTo: { name: 'CollaBrains support', address: 'office@collabrains.nl' },
    });
  });

  it('laat de eigenaar een ander (geverifieerd) adres kiezen', () => {
    process.env.MAIL_FROM = 'post@example.nl';
    process.env.MAIL_SENDER_NAME = 'Braini';
    process.env.MAIL_REPLY_TO = 'hallo@example.nl';
    expect(mailEnvelope()).toMatchObject({
      from: { name: 'Braini', address: 'post@example.nl' },
      replyTo: { address: 'hallo@example.nl' },
    });
  });

  it('valt terug op de merkstandaard als de omgeving onzin bevat', () => {
    process.env.MAIL_FROM = 'geen adres';
    process.env.MAIL_REPLY_TO = 'ook geen adres';
    expect(mailFromAddress()).toBe(SENDER_ADDRESS);
    expect(mailReplyTo()).toBe(REPLY_ADDRESS);
  });

  it('laat geen regeleinden in de naam toe', () => {
    process.env.MAIL_SENDER_NAME = 'Braini\nBcc: iemand@example.nl';
    expect(mailSenderName()).toBe('Braini Bcc: iemand@example.nl');
    expect(mailEnvelope().from.name).not.toMatch(/[\r\n]/);
  });
});

describe('de klantmail zelf', () => {
  it('komt van Braini en noemt de bestelling', async () => {
    const mail = await customerMail('paid', order, origin);
    expect(mail.subject).toBe('Betaling gelukt · CBO-ABC123');
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.text).toContain('Hoi Jan,');
    // Intl zet een harde spatie tussen teken en bedrag.
    expect(mail.text).toMatch(/€\s1,74/);
    expect(mail.text).toContain(`${origin}/bestellingen/${order.id}`);
    expect(mail.html).toContain('Braini');
    expect(mail.html).toContain('support@collabrains.nl');
  });

  it('gebruikt de kleuren van de site en geen externe afbeeldingen', async () => {
    const mail = await customerMail('sent', { ...order, tracking: '3SXYZ123' }, origin);
    expect(mail.html).toContain('#101331');
    expect(mail.html).toContain('#6b3cde');
    // Alles wat een ontvanger zou ophalen staat lokaal (cid:) — geen trackingpixel.
    const remote = [...mail.html.matchAll(/src="(?!cid:)([^"]*)"/g)].map((m) => m[1]);
    expect(remote).toEqual([]);
    expect(mail.attachments.every((a) => a.cid && a.content.length > 0)).toBe(true);
    expect(mail.html).toContain('3SXYZ123');
  });

  it('schrijft Duits als de bestelling Duits is', async () => {
    const mail = await customerMail('paid', { ...order, locale: 'de', name: 'Jürgen Müller' }, origin);
    expect(mail.subject).toMatch(/Zahlung erhalten/);
    expect(mail.text).toContain('Hallo Jürgen,');
    expect(mail.text).toMatch(/1,74/);
    expect(mail.html).toContain('lang="de"');
    expect(mail.text).toContain('/juridisch');
  });

  it('zegt het eerlijk als er geen track & trace is', async () => {
    const sent = await customerMail('sent', order, origin);
    expect(sent.text).toMatch(/geen bezorgbewijs|geen bezorgbevestiging/i);
    expect(sent.html).not.toContain('undefined');
    expect(sent.html).not.toContain('null');
  });

  it('begroet niemand bij naam als de naam ontbreekt', async () => {
    const mail = await customerMail('paid', { ...order, name: null }, origin);
    expect(mail.text.startsWith(mail.subject)).toBe(true);
    expect(mail.text).not.toContain('Hoi ,');
    expect(mail.html).not.toContain('Hoi ,');
  });

  it('houdt een rare naam buiten de opmaak', async () => {
    const mail = await customerMail('paid', { ...order, name: '<script>x</script>' }, origin);
    expect(mail.html).not.toContain('<script>x');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});
