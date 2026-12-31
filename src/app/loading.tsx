export default function Loading() {
  return (
    <main className="status-page" aria-busy="true" aria-live="polite">
      <div className="status-spinner" aria-hidden="true" />
      <p className="status-text">Laden… / Lädt…</p>
    </main>
  );
}
