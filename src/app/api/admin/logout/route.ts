import { NextResponse } from 'next/server';
import { deleteAdminSession, cookieOptions } from '@/lib/auth';
export async function POST(req: Request) {
  await deleteAdminSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set('cbo_admin', '', cookieOptions(req, 0));
  return res;
}
