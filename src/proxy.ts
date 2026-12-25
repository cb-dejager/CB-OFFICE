import { NextRequest, NextResponse } from 'next/server';
import { isPublicPage } from '@/lib/public-pages';

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPage(pathname)) {
    // Supply an explicit, crawlable language variant even on a first request without cookies.
    const lang = req.nextUrl.searchParams.get('taal');
    const forwarded = new Headers(req.headers);
    forwarded.set('x-office-language', lang === 'de' || lang === 'nl' ? lang : '');
    const res = NextResponse.next({ request: { headers: forwarded } });
    if ((lang === 'de' || lang === 'nl') && req.headers.get('sec-fetch-dest') === 'document') {
      res.cookies.set('cbo_language', lang, { sameSite: 'lax', path: '/', maxAge: 31536000 });
    }
    return res;
  }
  if (pathname.startsWith('/api/')) {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      ['cross-site', 'same-site'].includes(req.headers.get('sec-fetch-site') || '')
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else if (!req.cookies.has('cbo_session')) {
    // Hand the requested tool back to the login screen. The layout and API still verify the session.
    const dest = req.nextUrl.clone();
    dest.pathname = '/login';
    dest.search = '';
    dest.searchParams.set('next', pathname + search);
    return NextResponse.redirect(dest);
  }
  return NextResponse.next();
}
export const config = {
  matcher: [
    '/',
    '/scanner',
    '/gratis',
    '/sjablonen',
    '/pakket',
    '/juridisch',
    '/api/:path*',
    '/dashboard',
    '/brieven/:path*',
    '/clienten',
    '/contacten',
    '/agenda',
    '/bestellingen/:path*',
    '/profiel',
    '/generator',
    '/checkout',
  ],
};
