import type { Metadata } from 'next';
import DesignShowcase from './showcase';
import './design.css';

export const metadata: Metadata = {
  title: 'Designsysteem — CollaBrains Office',
  robots: { index: false, follow: false },
};

export default function DesignPage() {
  return <DesignShowcase />;
}
