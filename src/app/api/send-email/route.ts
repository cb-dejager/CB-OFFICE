import { mailEnvelope, transport } from '@/lib/mailer';
import { mailConfigured } from '@/lib/configuration';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { letters } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { isId } from '@/lib/office';
import { openFields } from '@/lib/document-fields';
import { createPdf } from '@/lib/printing';
import { allowCall } from '@/lib/limits';
import { readJsonBody } from '@/lib/request-body';

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Unauthorized' }, { status: 403 });
  const data = await readJsonBody(req, 8_000);
  if (
    !isId(data?.letterId) ||
    typeof data?.to !== 'string' ||
    data.to.length > 254 ||
    !/^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(data.to)
  )
    return Response.json({ error: 'Invalid request' }, { status: 422 });
  if (!mailConfigured()) return Response.json({ error: 'SMTP unavailable' }, { status: 503 });
  const [letter] = await db
    .select()
    .from(letters)
    .where(and(eq(letters.id, data.letterId), eq(letters.userId, user.id)))
    .limit(1);
  if (!letter?.body) return Response.json({ error: 'Document unavailable' }, { status: 404 });
  if (data.revision !== undefined && data.revision !== letter.updatedAt.toISOString())
    return Response.json({ error: 'Newer revision' }, { status: 409 });
  if (openFields(letter).length) return Response.json({ error: 'Incomplete document' }, { status: 422 });
  if (!allowCall('smtp', user.id)) return Response.json({ error: 'Limit reached' }, { status: 429 });
  try {
    const document = await createPdf([letter]);
    const mail = transport();
    const info = await mail.sendMail({
      ...mailEnvelope(),
      // De ontvanger van deze brief antwoordt aan de afzender, niet aan Braini.
      replyTo: { name: user.name || '', address: user.email },
      to: data.to,
      subject: (letter.subject || letter.title).replace(/[\r\n]/g, ' '),
      text:
        letter.locale === 'de'
          ? 'Im Anhang finden Sie meinen Brief als PDF.'
          : 'Bijgevoegd vindt u mijn brief als pdf.',
      attachments: [
        {
          filename: 'CollaBrains-Office.pdf',
          content: Buffer.from(document.output('arraybuffer')),
          contentType: 'application/pdf',
        },
      ],
    });
    if (!info.accepted.length) throw new Error('Mail rejected');
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Delivery failed' }, { status: 502 });
  }
}
