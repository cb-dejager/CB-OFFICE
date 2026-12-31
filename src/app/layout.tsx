import type { Metadata, Viewport } from 'next';
import { requestLanguage } from '@/lib/seo';
import { getCurrentUser } from '@/lib/auth';
import { hasPremium } from '@/lib/premium';
import { checkoutMode, mailConfigured } from '@/lib/configuration';
import { aiEnabled } from '@/lib/ai';
import { OfficeProvider } from '@/components/OfficeProvider';
import { BrainiHost } from '@/components/Braini';
import { businessContact } from '@/lib/office-contact';
import '@fontsource-variable/manrope';
import './globals.css';

export const metadata: Metadata = {
  title: 'CollaBrains Office — Brieven sturen zonder grenzen',
  description:
    'Schrijf en verstuur brieven in het Nederlands of Duits. Van foto of pdf naar een antwoord, klaar voor PostNL of Deutsche Post.',
  applicationName: 'CollaBrains Office',
  icons: { icon: '/brand/office.svg', apple: '/logo/icons/icon-192.png' },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#090912', viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const account = await getCurrentUser();
  const locale = await requestLanguage(account?.locale);
  const user = account
    ? { id: account.id, name: account.name || account.email, email: account.email, demo: !!account.isDemo }
    : null;
  // Premium = actief Stripe-abonnement; de scanner leest dit recht uit de context.
  const premium = account ? await hasPremium(account.id, account.isDemo) : false;
  return (
    <html lang={locale} data-scroll-behavior="smooth">
      <body>
        <OfficeProvider
          user={user}
          locale={locale}
          checkout={checkoutMode(user?.demo)}
          ai={aiEnabled() && !!user && !user.demo}
          mail={mailConfigured() && !!user && !user.demo}
          premium={premium}
        >
          <BrainiHost contact={businessContact()}>{children}</BrainiHost>
        </OfficeProvider>
      </body>
    </html>
  );
}
