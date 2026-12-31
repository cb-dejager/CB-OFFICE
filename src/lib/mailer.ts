import nodemailer from 'nodemailer';
import { mailConfigured } from './configuration';

/**
 * De afzender is altijd Braini, niet "Office": klanten krijgen post van de
 * assistent die ze al kennen uit de app. Het adres staat vast (SPF/DKIM hangen
 * aan dat domein); een antwoord komt bij de mens uit bij office@.
 */
export const BRAINI_ADDRESS = 'braini@collabrains.nl';
export const OFFICE_REPLY_ADDRESS = 'office@collabrains.nl';
export const BRAINI_NAME = 'Braini van CollaBrains';

function clean(value?: string | null) {
  return (value || '').replace(/[\r\n]+/g, ' ').trim();
}

/** Het afzenderadres: `MAIL_FROM` als de eigenaar iets anders wil, anders Braini. */
export function mailFromAddress() {
  const configured = clean(process.env.MAIL_FROM);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured) ? configured : BRAINI_ADDRESS;
}

export function mailSenderName() {
  return clean(process.env.MAIL_SENDER_NAME) || BRAINI_NAME;
}

/** Antwoorden gaan naar een mens, niet naar een verzendend account. */
export function mailReplyTo() {
  const configured = clean(process.env.MAIL_REPLY_TO);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured) ? configured : OFFICE_REPLY_ADDRESS;
}

/** Klaar om aan nodemailer te geven: naam én adres. */
export function mailFrom() {
  return { name: mailSenderName(), address: mailFromAddress() };
}

export function mailEnvelope() {
  return { from: mailFrom(), replyTo: { name: 'CollaBrains Office', address: mailReplyTo() } };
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
