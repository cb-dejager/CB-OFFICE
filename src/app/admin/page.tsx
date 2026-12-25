import { verifyAdmin } from '@/lib/auth';
import { PrintRoom } from '@/components/PrintRoom';

export default async function AdminPage() {
  return <PrintRoom signedIn={await verifyAdmin()} />;
}
