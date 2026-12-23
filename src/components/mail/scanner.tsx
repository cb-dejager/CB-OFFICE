"use client";

/** Keyboard-wedge scan station: the scanner types the code and presses Enter. */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ADMIN_SESSION_HEADER, adminToken, api, ApiError } from "@/lib/api-client";
import { isValidBarcode, normalizeScannedBarcode } from "@/lib/mail/barcode";
import type { MailStatus } from "@/lib/mail/status";

const MODES = [
  { target: "PRINTED", label: "Geprint", station: "printer-01" },
  { target: "READY_FOR_PICKUP", label: "In de transportbak", station: "outbox-bin-a" },
  { target: "DISPATCHED", label: "Meenemen (uitscannen)", station: "dispatch-gate" },
  { target: "RETURNED", label: "Retour ontvangen", station: "inbox" },
] as const satisfies readonly { target: MailStatus; label: string; station: string }[];

const STATUS_LABEL: Record<MailStatus, string> = {
  CREATED: "aangemaakt, nog niet als geprint gescand", PRINTED: "geprint", READY_FOR_PICKUP: "in de transportbak",
  DISPATCHED: "meegenomen", RETURNED: "retour", CANCELLED: "geannuleerd",
};

type Result = { ok: boolean; title: string; detail: string };
type Item = { barcode: string; recipient_lines: string[] };

const headers = (): Record<string, string> => {
  const token = adminToken.get();
  return token ? { [ADMIN_SESSION_HEADER]: token } : {};
};

function beep(context: AudioContext, ok: boolean) {
  // Success: one high tone. Failure: two low, longer tones.
  for (const [start, frequency] of ok ? [[0, 1320]] : [[0, 220], [0.25, 180]]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = ok ? "sine" : "square";
    oscillator.frequency.value = frequency;
    gain.gain.value = 0.2;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(context.currentTime + start);
    oscillator.stop(context.currentTime + start + (ok ? 0.12 : 0.2));
  }
}

export function MailScanner() {
  const [mode, setMode] = useState(1);
  const [operator, setOperator] = useState("op-01");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [bin, setBin] = useState<{ count: number; items: Item[] } | null>(null);
  const [locked, setLocked] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const audio = useRef<AudioContext | null>(null);
  // Scans are processed one after another so a fast operator never loses one.
  const queue = useRef(Promise.resolve());

  const loadBin = useCallback(async () => {
    try {
      setBin(await api<{ count: number; items: Item[] }>("/v1/mail-items?status=READY_FOR_PICKUP", { headers: headers() }));
      setLocked(false);
    } catch (error) {
      setBin(null);
      if (error instanceof ApiError && error.status === 401) setLocked(true);
    }
  }, []);
  useEffect(() => { queueMicrotask(() => void loadBin()); }, [loadBin]);

  const report = (next: Result) => {
    setResult(next);
    if (audio.current) beep(audio.current, next.ok);
  };

  async function process(raw: string, target: MailStatus, station: string) {
    const barcode = normalizeScannedBarcode(raw);
    if (!isValidBarcode(barcode)) return report({ ok: false, title: "Onleesbare code", detail: `„${raw}” klopt niet (controlecijfer). Scan opnieuw.` });
    const json = { target_status: target, station, operator_id: operator.trim() || "onbekend", idempotency_key: crypto.randomUUID(), sessionToken: adminToken.get() ?? undefined };
    const send = () => api<{ duplicate: boolean; ready_count: number }>(`/v1/mail-items/${barcode}/scan`, { method: "POST", json, headers: headers() });
    try {
      // One retry with the same key: if the first request did arrive, nothing is logged twice.
      await send().catch((error) => { if (error instanceof ApiError && error.status < 500) throw error; return send(); });
      report({ ok: true, title: barcode, detail: `Geregistreerd: ${STATUS_LABEL[target]}.` });
    } catch (error) {
      const failure = error instanceof ApiError ? error.code : "network";
      if (error instanceof ApiError && error.status === 401) setLocked(true);
      report({ ok: false, title: barcode, detail: ({
        unknown_barcode: "Onbekende code. Dit stuk staat niet in het systeem.",
        already_in_status: `Al geregistreerd als „${STATUS_LABEL[target]}”.`,
        invalid_transition: `Deze stap kan niet. Controleer of de vorige stap (printen / in de bak) is gescand.`,
        unauthorized: "Niet ontgrendeld.",
      } as Record<string, string>)[failure] ?? "Niet opgeslagen. Controleer de verbinding en scan opnieuw." });
    }
    await loadBin();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const raw = code.trim();
    setCode("");
    input.current?.focus();
    if (!raw) return;
    audio.current ??= new AudioContext();
    const { target, station } = MODES[mode];
    queue.current = queue.current.then(() => process(raw, target, station));
  }

  return (
    <main className="min-h-dvh bg-slate-50 p-4 text-slate-900" lang="nl">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Poststation</h1>
          <Link href="/admin" className="underline">Beheer</Link>
        </div>
        {locked && <p role="alert" className="rounded-xl bg-amber-100 p-4">Ontgrendel eerst het <Link href="/admin" className="underline">beheer</Link> en open deze pagina opnieuw.</p>}

        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-1 font-semibold">Wat scan je?</legend>
          {MODES.map((m, i) => (
            <label key={m.target} className={`cursor-pointer rounded-xl border-2 p-3 text-center font-semibold focus-within:ring-4 focus-within:ring-violet-300 ${mode === i ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white"}`}>
              <input type="radio" name="mode" className="sr-only" checked={mode === i} onChange={() => { setMode(i); setResult(null); }} />
              {m.label}
            </label>
          ))}
        </fieldset>

        <label className="block">Medewerker-ID
          <input value={operator} maxLength={60} onChange={(e) => setOperator(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-400 bg-white p-2" />
        </label>

        <form onSubmit={submit}>
          <label htmlFor="scan" className="font-semibold">Barcode</label>
          <input ref={input} id="scan" autoFocus autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)}
            className="mt-1 block w-full rounded-lg border-2 border-slate-500 bg-white p-3 text-xl" placeholder="Scan of typ, dan Enter" />
        </form>

        <div role="status" aria-live="assertive" data-ok={result?.ok} className={`flex min-h-44 flex-col items-center justify-center rounded-2xl p-4 text-center ${!result ? "border-2 border-dashed border-slate-300 bg-white" : result.ok ? "bg-green-700 text-white" : "bg-red-700 text-white"}`}>
          {result ? <><p className="text-3xl font-bold">{result.ok ? "✓" : "✕"} {result.title}</p><p className="mt-2 text-lg">{result.detail}</p></> : <p>Klaar om te scannen.</p>}
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-semibold">Nog in de transportbak: <span data-testid="bin-count">{bin?.count ?? "–"}</span></h2>
          <ul className="mt-2 divide-y divide-slate-200">
            {bin?.items.map((item) => <li key={item.barcode} className="flex flex-wrap justify-between gap-2 py-2"><code>{item.barcode}</code><span className="text-slate-600">{item.recipient_lines[0]}</span></li>)}
          </ul>
        </section>
      </div>
    </main>
  );
}
