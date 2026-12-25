import { publicMetadata } from '@/lib/seo';

export const generateMetadata = () => publicMetadata('/juridisch');

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
