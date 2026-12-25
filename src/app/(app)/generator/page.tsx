import { Suspense } from 'react';
import { LetterStudio } from '@/components/LetterStudio';

export default function GeneratorPage() {
  return (
    <Suspense>
      <LetterStudio assistant />
    </Suspense>
  );
}
