import { publicMetadata } from '@/lib/seo';

export const generateMetadata = () => publicMetadata('/pdf-ondertekenen');

export default function SignPdfLayout({ children }: { children: React.ReactNode }) {
  return children;
}
