import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Wachtwoordregistratie is verwijderd. Gebruik /api/auth/passkey/register.' },
    { status: 410 },
  );
}
