import { timingSafeEqual } from 'node:crypto';
import { flushOrderEmails } from '@/lib/order-emails';
import { hashToken } from '@/lib/auth';

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const token = request.headers.get('authorization') || '';
  if (
    !secret ||
    secret.length < 24 ||
    !timingSafeEqual(Buffer.from(hashToken(token)), Buffer.from(hashToken(`Bearer ${secret}`)))
  ) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return Response.json(await flushOrderEmails());
}
