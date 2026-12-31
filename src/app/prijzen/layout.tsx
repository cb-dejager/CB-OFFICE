import { publicMetadata } from '@/lib/seo';

export const generateMetadata = () => publicMetadata('/prijzen');

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
