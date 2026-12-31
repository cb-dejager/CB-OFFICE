import { describe, expect, it } from 'vitest';
import { publicPages, publicTitle, type PublicPage } from '@/lib/public-pages';
import { pageUrls } from '@/lib/seo';

const pages = Object.keys(publicPages) as PublicPage[];

describe('de publieke pagina’s, in twee talen', () => {
  it('heeft voor elke pagina een Nederlandse én een Duitse titel met omschrijving', () => {
    for (const path of pages) {
      for (const lang of ['nl', 'de'] as const) {
        const [title, description] = publicPages[path][lang];
        expect(title.trim(), `${path} ${lang} titel`).not.toBe('');
        expect(description.trim(), `${path} ${lang} omschrijving`).not.toBe('');
        // De zoekmachine knipt de omschrijving af rond 155 tekens; alles onder
        // de honderd zegt te weinig over de pagina om te worden aangeklikt.
        expect(description.length, `${path} ${lang} lengte`).toBeGreaterThan(99);
        expect(description.length, `${path} ${lang} lengte`).toBeLessThan(260);
        expect(description, `${path} ${lang} dubbele spaties`).not.toMatch(/\s{2}/);
        expect(description.endsWith('.'), `${path} ${lang} eindigt met een punt`).toBe(true);
      }
      expect(publicPages[path].nl[0], `${path} titel is echt vertaald`).not.toBe(publicPages[path].de[0]);
      expect(publicPages[path].nl[1], `${path} omschrijving is echt vertaald`).not.toBe(
        publicPages[path].de[1],
      );
    }
  });

  it('houdt de titel kort genoeg voor de zoekresultaten', () => {
    for (const path of pages) {
      expect(publicTitle(path, false).length, `${path} nl`).toBeLessThan(100);
      expect(publicTitle(path, true).length, `${path} de`).toBeLessThan(100);
      expect(publicTitle(path, false)).toContain('CollaBrains Office');
    }
  });

  it('verwijst per taal naar de juiste variant', () => {
    expect(pageUrls('/juridisch')).toEqual({
      nl: pageUrls('/juridisch').nl,
      de: `${pageUrls('/juridisch').nl}?taal=de`,
      'x-default': pageUrls('/juridisch').nl,
    });
    expect(pageUrls('/juridisch').nl.endsWith('/juridisch')).toBe(true);
  });

  it('noemt op /juridisch de vervoerders en het herroepingsrecht', () => {
    // De pagina is de enige plek waar de klant de vervoersvoorwaarden leest; de
    // omschrijving hoort dat te verraden, anders vindt niemand hem.
    for (const lang of ['nl', 'de'] as const) {
      const [title, description] = publicPages['/juridisch'][lang];
      expect(`${title} ${description}`).toMatch(/PostNL/);
      expect(`${title} ${description}`).toMatch(/Deutsche Post/);
    }
    expect(publicPages['/juridisch'].nl.join(' ')).toMatch(/vervoer/i);
    expect(publicPages['/juridisch'].de.join(' ')).toMatch(/Versand/);
    expect(publicPages['/juridisch'].nl.join(' ')).toMatch(/herroepingsrecht/i);
  });
});
