import { getCurrentUser } from "@/lib/auth/session";
import { resolveCheckoutOutcome } from "@/lib/payments";
import { CheckoutSuccessCard, CheckoutSuccessClient } from "@/components/checkout/checkout-success-client";

export const dynamic = "force-dynamic";

/** Return page after Stripe Checkout. Verifies the payment with Stripe instead of trusting the redirect. */
export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; order?: string; plan?: string; credits?: string; demo?: string }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const demo = params.demo === "1";

  if (!user) {
    return (
      <CheckoutSuccessClient
        sessionId={params.session_id}
        order={params.order}
        plan={params.plan}
        credits={params.credits}
        demo={demo}
      />
    );
  }

  const outcome = await resolveCheckoutOutcome({
    sessionId: params.session_id,
    orderId: params.order,
    plan: params.plan,
    credits: params.credits,
  }, user);
  return <CheckoutSuccessCard outcome={outcome} demo={demo} />;
}
