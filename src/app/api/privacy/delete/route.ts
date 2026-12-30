import { NextResponse } from 'next/server';
import { cookieOptions, getCurrentUser } from '@/lib/auth';
import { eraseAccount } from '@/lib/account-erasure';
import { readJsonBody } from '@/lib/request-body';

/**
 * Account verwijderen. Wat blijft, staat in `src/lib/account-erasure.ts`:
 * betaalde/verzonden orders blijven als financiële regel bestaan (zonder naam,
 * adres of brieftekst), al het andere verdwijnt — inclusief het Paperless-archief.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.isDemo) return NextResponse.json({ error: 'Demo-account is beschermd' }, { status: 409 });
  const data = await readJsonBody(req, 2_000);
  if (!['VERWIJDEREN', 'LÖSCHEN'].includes(data?.confirm))
    return NextResponse.json({ error: 'Ongeldige bevestiging' }, { status: 400 });

  const result = await eraseAccount(user.id);
  if (!result.ok) return NextResponse.json({ error: 'Pending fulfilment' }, { status: 409 });

  const response = NextResponse.json({
    ok: true,
    retainedOrders: result.retainedOrders,
    deletedOrders: result.deletedOrders,
    documents: result.documents,
  });
  // Een half opgeruimd archief is geen reden om het account te laten bestaan,
  // maar het mag ook niet stil gebeuren: de beheerder ziet het in de log.
  if (result.leftovers.length > 0) {
    console.warn(`[privacy] ${result.leftovers.length} document(en) niet verwijderd uit ${result.leftoverTag}`);
  }
  response.cookies.set('cbo_session', '', cookieOptions(req, 0));
  return response;
}
