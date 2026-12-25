import { Suspense } from 'react';
import { LetterStudio } from '@/components/LetterStudio';

export default async function EditLetterPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <LetterStudio id={(await params).id} />
    </Suspense>
  );
}
