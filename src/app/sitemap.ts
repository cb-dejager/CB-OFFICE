import type { MetadataRoute } from 'next';
import { publicPages, type PublicPage } from '@/lib/public-pages';
import { pageUrls } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap {
  return (Object.keys(publicPages) as PublicPage[]).flatMap((path) => {
    const languages = pageUrls(path);
    return [languages.nl, languages.de].map((url) => ({ url, alternates: { languages } }));
  });
}
