import { timingSafeEqual, createHash } from 'node:crypto';
import { helpReply, helpTopic, type BrainiTopic } from '@/lib/braini';
import { allowCall } from '@/lib/limits';
import { officeOrigin } from '@/lib/configuration';
import { supportSite } from '@/lib/office-contact';
import { readJsonBody } from '@/lib/request-body';

const topics: Partial<Record<BrainiTopic, string>> = {
  scan: '/scanner',
  pdf: '/scanner',
  write: '/gratis?start=ai',
  sign: '/gratis?start=write',
  template: '/sjablonen',
  price: '/#tarieven',
  delivery: '/#tarieven',
  tracking: '/pakket',
  account: '/login',
  privacy: '/juridisch',
  start: '/',
};
const headers = { 'Cache-Control': 'private, no-store' };
const digest = (value: string) => createHash('sha256').update(value).digest();

/** Optional server-to-server FAQ adapter. Not an internet-facing Meta or telephony webhook.
 * The calling service owns provider verification, consent and handoff. No user/session lookup here. */
export async function POST(request: Request) {
  const key = process.env.BRAINI_RELAY_TOKEN?.trim();
  const origin = officeOrigin();
  if (!key || key.length < 32 || !origin) return new Response(null, { status: 404, headers });
  if (!timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${key}`))) {
    return new Response(null, { status: 401, headers });
  }
  if (!allowCall('help', 'relay')) return new Response(null, { status: 429, headers });
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return new Response(null, { status: 415, headers });
  }
  const payload = await readJsonBody(request, 4_096);
  if (payload === null) return new Response(null, { status: 413, headers });
  if (
    typeof payload?.question !== 'string' ||
    !payload.question.trim() ||
    payload.question.length > 700 ||
    !['nl', 'de'].includes(payload.locale) ||
    Object.keys(payload).some((k) => k !== 'question' && k !== 'locale')
  ) {
    return new Response(null, { status: 422, headers });
  }
  const de = payload.locale === 'de';
  const topic = helpTopic(payload.question);
  const handover = ['contact', 'unknown', 'legal'].includes(topic);
  const path = topics[topic];
  const url = path ? new URL(path, origin) : null;
  if (de && url && topic !== 'account') url.searchParams.set('taal', 'de');
  // Channel-specific replies never ask for personal details or imply a follow-up call was placed.
  const text =
    topic === 'write'
      ? de
        ? 'Öffne das Briefstudio, um einen Brief vorzubereiten. Prüfe ihn selbst vor dem Versand.'
        : 'Open de Briefstudio om je brief voor te bereiden. Controleer hem zelf voordat je hem verstuurt.'
      : topic === 'privacy' || topic === 'contact'
        ? de
          ? 'Teile hier keine persönlichen Daten. Für individuelle Hilfe wende dich an den CollaBrains-Support.'
          : 'Deel hier geen persoonsgegevens. Voor persoonlijke hulp kun je terecht bij CollaBrains Support.'
        : helpReply(topic, de, false);
  return Response.json(
    {
      name: 'Braini',
      locale: payload.locale,
      topic,
      text,
      handover,
      url: handover ? supportSite : (url?.href ?? null),
    },
    { headers },
  );
}
