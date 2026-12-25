import { publicMetadata } from '@/lib/seo';
import { getCurrentUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { TemplateLibrary } from '@/components/TemplateLibrary';

export const generateMetadata = () => publicMetadata('/sjablonen');

export default async function TemplatePage() {
  if (await getCurrentUser())
    return (
      <AppShell>
        <TemplateLibrary personal />
      </AppShell>
    );
  return (
    <div className="template-site">
      <BrandHeader active="/sjablonen" home />
      <main>
        <TemplateLibrary />
      </main>
      <BrandFooter />
    </div>
  );
}
