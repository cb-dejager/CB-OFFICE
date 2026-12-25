import { handleStripeCallback } from '@/lib/payments';
import { OrderProblem } from '@/lib/order-store';
import { scheduleEmails } from '@/lib/order-emails';

export async function POST(request: Request) {
  try {
    const result = await handleStripeCallback(await request.text(), request.headers.get('stripe-signature'));
    if (result?.checkoutMode === 'live' && result.paidAt) scheduleEmails();
    return Response.json({ received: true });
  } catch (error) {
    return Response.json({ received: false }, { status: error instanceof OrderProblem ? error.status : 500 });
  }
}
