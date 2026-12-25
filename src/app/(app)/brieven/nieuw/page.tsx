import { Suspense } from 'react';
import { LetterStudio } from '@/components/LetterStudio';

export default function NewLetterPage() {
  return (
    <Suspense>
      <LetterStudio />
    </Suspense>
  );
}
