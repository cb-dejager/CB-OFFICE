import type { Metadata } from 'next';
import { headers, cookies } from 'next/headers';
import { officeOrigin } from './configuration';
import { publicPages, publicTitle, type PublicPage } from './public-pages';

// Never use a request's arbitrary Host header in public links or structured data.
export const siteOrigin = () => officeOrigin() ?? 'https://office.collabrains.nl';
export function pageUrls(path: PublicPage) {
  const url = siteOrigin() + path;
  return { nl: url, de: `${url}?taal=de`, 'x-default': url };
}

export async function requestLanguage(fallback?: string | null) {
  const [requestHeaders, jar] = await Promise.all([headers(), cookies()]);
  const explicit = requestHeaders.get('x-office-language');
  const preferred =
    explicit === 'de' || explicit === 'nl' ? explicit : (jar.get('cbo_language')?.value ?? fallback);
  return preferred === 'de' ? ('de' as const) : ('nl' as const);
}

export async function publicMetadata(path: PublicPage): Promise<Metadata> {
  const lang = await requestLanguage();
  const de = lang === 'de';
  const links = pageUrls(path);
  const title = publicTitle(path, de);
  const description = publicPages[path][lang][1];
  const image = `${siteOrigin()}/brand/office-${lang}.jpg`;
  return {
    title,
    description,
    alternates: { canonical: links[lang], languages: links },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      url: links[lang],
      siteName: 'CollaBrains Office',
      title,
      description,
      locale: de ? 'de_DE' : 'nl_NL',
      alternateLocale: de ? 'nl_NL' : 'de_DE',
      images: [{ url: image, width: 1200, height: 630, alt: 'CollaBrains Office' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export async function officeSchema() {
  const lang = await requestLanguage();
  const url = siteOrigin();
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'CollaBrains Office',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: pageUrls('/')[lang],
    inLanguage: ['nl', 'de'],
    description: publicPages['/'][lang][1],
    image: `${url}/brand/office-${lang}.jpg`,
    publisher: {
      '@type': 'Organization',
      name: 'CollaBrains',
      url: 'https://collabrains.nl',
      logo: `${url}/logo/collabrains-logo.png`,
    },
    offers: {
      '@type': 'Offer',
      name: lang === 'de' ? 'Dokumentenscanner' : 'Documentscanner',
      price: '0',
      priceCurrency: 'EUR',
      url: pageUrls('/scanner')[lang],
    },
  }).replaceAll('<', '\\u003c');
}
