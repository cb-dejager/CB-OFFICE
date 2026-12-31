'use client';
// Vangnet voor fouten in de root-layout zelf. Draait buiten OfficeProvider,
// daarom zonder vertaalhook: beide talen staan naast elkaar.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="nl">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#f6f6fb', color: '#151526' }}>
        <main style={{ maxWidth: 520, margin: '12vh auto', padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 28, marginBottom: 12 }}>Er ging iets mis / Etwas ist schiefgelaufen</h1>
          <p style={{ color: '#6b6a7c', lineHeight: 1.5 }}>
            Probeer het opnieuw. / Versuchen Sie es erneut.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ marginTop: 20, padding: '12px 22px', borderRadius: 999, border: 0, background: '#7043ed', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            Opnieuw / Erneut
          </button>
        </main>
      </body>
    </html>
  );
}
