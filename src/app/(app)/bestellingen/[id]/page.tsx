import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { accountOrder, customerOrder } from '@/lib/order-store';
import { ShipmentDetails } from '@/components/ShipmentDetails';
import type { Order } from '@/lib/office';

export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const order = await accountOrder((await params).id, user.id);
  if (!order) notFound();
  const data: Order = JSON.parse(JSON.stringify(customerOrder(order)));
  const { checkout } = await searchParams;
  return (
    <ShipmentDetails key={order.id} initial={data} returned={checkout === 'return' || checkout === 'back'} />
  );
}
