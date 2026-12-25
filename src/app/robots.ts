import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/admin',
        '/dashboard',
        '/profiel',
        '/brieven',
        '/clienten',
        '/contacten',
        '/bestellingen',
        '/generator',
        '/checkout',
        '/agenda',
      ],
    },
    sitemap: `${siteOrigin()}/sitemap.xml`,
  };
}
