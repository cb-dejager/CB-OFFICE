"use client";

import { LegalPageShell } from "@/components/legal/legal-shell";
import { CookieSettingsClient } from "@/components/legal/cookie-settings-client";

export function CookiePageClient() {
  return (
    <LegalPageShell
      eyebrow="TTDSG · DSGVO"
      title={{ de: "Cookie-Einstellungen", nl: "Cookie-instellingen", en: "Cookie Settings" }}
      subtitle={{
        de: "Sie entscheiden selbst: Optionale Kategorien bleiben deaktiviert, bis Sie aktiv zustimmen.",
        nl: "Jij beslist zelf: optionele categorieën blijven uit totdat je actief toestemt.",
        en: "You decide: optional categories remain disabled until you actively opt in.",
      }}
    >
      {(locale) => <CookieSettingsClient locale={locale} />}
    </LegalPageShell>
  );
}
