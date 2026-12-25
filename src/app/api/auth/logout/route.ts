import { NextResponse } from 'next/server';
import { deleteSession, cookieOptions } from '@/lib/auth';
export async function POST(req: Request) {
  await deleteSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set('cbo_session', '', cookieOptions(req, 0));
  return res;
}
