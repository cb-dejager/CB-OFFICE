import nodemailer from 'nodemailer';
import { mailConfigured } from './configuration';

/**
 * Klanten krijgen post van Braini — de assistent die ze al kennen uit de app —
 * maar het adres moet een mailbox zijn die nu al bestaat en die je SMTP-server
 * mag gebruiken. Daarom is dat voorlopig `support@collabrains.nl`. Zodra
 * `braini@collabrains.nl` is aangemaakt en met SPF/DKIM/DMARC is geautoriseerd,
 * zet je `MAIL_FROM=braini@collabrains.nl`: de naam blijft hetzelfde, alleen het
 * adres verandert. Antwoorden landen standaard ook bij support@, waar een mens
 * meeleest; `MAIL_REPLY_TO` kan dat naar office@ verschuiven.
 */
export const SENDER_ADDRESS = 'support@collabrains.nl';
export const REPLY_ADDRESS = 'support@collabrains.nl';
export const BRAINI_NAME = 'Braini van CollaBrains';

function clean(value?: string | null) {
  return (value || '').replace(/[\r\n]+/g, ' ').trim();
}

function valid(address: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);
}

/** Het afzenderadres: `MAIL_FROM` als de eigenaar iets anders wil, anders support@. */
export function mailFromAddress() {
  const configured = clean(process.env.MAIL_FROM);
  return valid(configured) ? configured : SENDER_ADDRESS;
}

export function mailSenderName() {
  return clean(process.env.MAIL_SENDER_NAME) || BRAINI_NAME;
}

/** Antwoorden gaan naar een mens, niet naar een verzendend account. */
export function mailReplyTo() {
  const configured = clean(process.env.MAIL_REPLY_TO);
  return valid(configured) ? configured : REPLY_ADDRESS;
}

/** Klaar om aan nodemailer te geven: naam én adres. */
export function mailFrom() {
  return { name: mailSenderName(), address: mailFromAddress() };
}

export function mailEnvelope() {
  return { from: mailFrom(), replyTo: { name: 'CollaBrains support', address: mailReplyTo() } };
}

export function transport() {
  if (!mailConfigured()) throw new Error('SMTP unavailable');
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 20_000,
  });
}
