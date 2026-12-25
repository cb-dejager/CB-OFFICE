import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Wachtwoord- en demo-login zijn verwijderd. Gebruik /api/auth/passkey/login.' },
    { status: 410 },
  );
}
