import { publicMetadata } from '@/lib/seo';
import { Suspense } from 'react';
import { BrandHeader, BrandFooter } from '@/components/BrandHeader';
import { LetterStudio } from '@/components/LetterStudio';

export const generateMetadata = () => publicMetadata('/gratis');

export default function GratisPage() {
  return (
    <div className="light-site">
      <BrandHeader />
      <main className="wrap guest-studio">
        <Suspense>
          <LetterStudio guest assistant />
        </Suspense>
      </main>
      <BrandFooter />
    </div>
  );
}
