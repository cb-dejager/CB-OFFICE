import { publicMetadata } from '@/lib/seo';

export const generateMetadata = () => publicMetadata('/scanner');

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
