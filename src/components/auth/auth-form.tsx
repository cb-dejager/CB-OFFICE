"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { useI18n } from "@/i18n/provider";
import { Button, Field, Input } from "@/components/ui";
import { CinematicGlobe } from "@/components/landing/cinematic-globe";
import { establishSession } from "@/lib/auth/client-session";
import { errorKey, type MessageKey } from "@/i18n/messages";
import type { SessionUser } from "@/lib/types";
import {
  api,
  ApiError,
  clearFallbackSessionToken,
  getFallbackSessionToken,
} from "@/lib/api-client";

type AuthMode = "login" | "register";
type AuthOptionsJSON = Parameters<typeof startAuthentication>[0]["optionsJSON"];
type RegOptionsJSON = Parameters<typeof startRegistration>[0]["optionsJSON"];

const noSubscribe = () => () => {};
const checkPasskeySupport = () =>
  typeof window !== "undefined" && window.isSecureContext && browserSupportsWebAuthn();

/**
 * Passkey-only authentication view paired with the 3D cinematic globe.
 * - Login uses discoverable (resident) WebAuthn passkeys: zero email or password fields.
 * - Registration collects name + email for account & order confirmations, then binds a passkey.
 */
export function AuthForm({
  initialMode,
  next,
}: {
  initialMode: AuthMode;
  next: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const supported = useSyncExternalStore(noSubscribe, checkPasskeySupport, () => true);

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [loginOptions, setLoginOptions] = useState<AuthOptionsJSON | null>(null);
  const redirectTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    };
  }, []);

  // Redirect already-authenticated tab sessions (header fallback for preview iframes).
  useEffect(() => {
    if (!getFallbackSessionToken() || busy || success) return;
    const controller = new AbortController();
    api("/api/auth/me", { signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) router.replace(next);
      })
      .catch((err) => {
        if (
          !controller.signal.aborted &&
          err instanceof ApiError &&
          err.status === 401
        ) {
          clearFallbackSessionToken();
        }
      });
    return () => controller.abort();
  }, [next, router, busy, success]);

  // Pre-fetch discoverable login challenge so Safari keeps the WebAuthn call
  // inside the user's click/tap gesture.
  async function loadDiscoverableOptions(): Promise<AuthOptionsJSON | null> {
    try {
      const status = await api<{ available: boolean; options?: AuthOptionsJSON }>(
        "/api/auth/passkey/login/options",
        { method: "POST", json: {}, cookieOnly: true },
      );
      if (status.available && status.options) {
        setLoginOptions(status.options);
        return status.options;
      }
    } catch {
      // Errors surface when the visitor presses the button.
    }
    setLoginOptions(null);
    return null;
  }

  useEffect(() => {
    if (mode !== "login" || !supported || success) return;
    let active = true;
    api<{ available: boolean; options?: AuthOptionsJSON }>(
      "/api/auth/passkey/login/options",
      { method: "POST", json: {}, cookieOnly: true },
    )
      .then((status) => {
        if (active && status.available && status.options) {
          setLoginOptions(status.options);
        }
      })
      .catch(() => {
        if (active) setLoginOptions(null);
      });
    return () => {
      active = false;
    };
  }, [mode, supported, success]);

  function switchMode(target: AuthMode) {
    if (busy || success) return;
    setMode(target);
    setError(null);
  }

  function finishSignIn() {
    setSuccess(true);
    redirectTimer.current = window.setTimeout(() => {
      router.replace(next);
    }, 450);
  }

  async function handlePasskeyLogin() {
    if (busy || success || !supported) return;
    setBusy(true);
    setError(null);
    try {
      const options = loginOptions ?? (await loadDiscoverableOptions());
      if (!options) throw new ApiError("passkey_verification_failed", 400);

      const response = await startAuthentication({ optionsJSON: options });
      const result = await api<{ ok: boolean; token: string; user: SessionUser }>(
        "/api/auth/passkey/login",
        { method: "POST", json: { response }, cookieOnly: true },
      );
      if (!result.token || !result.user?.id) throw new ApiError("generic", 502);
      await establishSession(result.token, result.user);
      finishSignIn();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(errorKey(err.code));
      } else {
        setError("auth.passkeyFailed");
      }
      // Refresh the single-use challenge after a cancellation or failure.
      await loadDiscoverableOptions();
      setBusy(false);
    }
  }

  async function handlePasskeyRegister(event: FormEvent) {
    event.preventDefault();
    if (busy || success || !supported) return;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedName || !trimmedEmail) return;

    setBusy(true);
    setError(null);
    try {
      const { options } = await api<{ options: RegOptionsJSON }>(
        "/api/auth/passkey/register/options",
        {
          method: "POST",
          json: { name: trimmedName, email: trimmedEmail },
          cookieOnly: true,
        },
      );
      const response = await startRegistration({ optionsJSON: options });
      const result = await api<{ ok: boolean; token: string; user: SessionUser }>(
        "/api/auth/passkey/register",
        {
          method: "POST",
          json: { email: trimmedEmail, response },
          cookieOnly: true,
        },
      );
      if (!result.token || !result.user?.id) throw new ApiError("generic", 502);
      await establishSession(result.token, result.user);
      finishSignIn();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(errorKey(err.code));
      } else {
        setError("auth.passkeyFailed");
      }
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    if (mode === "register") {
      void handlePasskeyRegister(event);
    } else {
      event.preventDefault();
      void handlePasskeyLogin();
    }
  }

  return (
    <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-12 lg:gap-14 lg:py-16">
      <div className="hidden lg:col-span-6 lg:block">
        <div className="globe-stage globe-stage--auth">
          <div className="globe-stage__glow" aria-hidden="true" />
          <CinematicGlobe variant="auth" />
        </div>
        <div className="mx-auto mt-6 max-w-[460px] text-center">
          <h2 className="text-balance text-[2rem] font-bold leading-[1.1] tracking-[-0.035em] text-ink">
            {t("auth.passkeyAsideTitle1")}{" "}
            <span className="text-brand-600">{t("auth.passkeyAsideTitle2")}</span>
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-mute">
            {t("auth.passkeyAsideText")}
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[460px] lg:col-span-6">
        <div className="cb-card cb-card-glow p-6 sm:p-9">
          <div className="flex items-center justify-between gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-200/80">
              {success ? (
                <Check className="size-6 text-mint-deep" aria-hidden="true" />
              ) : (
                <Fingerprint className="size-6" strokeWidth={1.65} aria-hidden="true" />
              )}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-[11px] font-bold tracking-[0.04em] text-brand-700 uppercase">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              WebAuthn · Passkey
            </span>
          </div>

          <h1 className="mt-5 text-[1.75rem] font-bold tracking-[-0.035em] text-ink">
            {mode === "register"
              ? t("auth.passkeyRegisterTitle")
              : t("auth.passkeyOnlyTitle")}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-mute">
            {mode === "register"
              ? t("auth.passkeyRegisterSubtitle")
              : t("auth.passkeyOnlySubtitle")}
          </p>

          <div
            className="mt-6 grid grid-cols-2 rounded-2xl border border-line bg-paper p-1"
            role="tablist"
            aria-label={t("auth.passkeyTabLogin")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              disabled={busy || success}
              onClick={() => switchMode("login")}
              className={`min-h-10 rounded-xl text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-ink shadow-sm"
                  : "text-mute hover:text-ink"
              }`}
            >
              {t("auth.passkeyTabLogin")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              disabled={busy || success}
              onClick={() => switchMode("register")}
              className={`min-h-10 rounded-xl text-sm font-semibold transition ${
                mode === "register"
                  ? "bg-white text-ink shadow-sm"
                  : "text-mute hover:text-ink"
              }`}
            >
              {t("auth.passkeyTabRegister")}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "register" ? (
              <>
                <Field label={t("auth.name")} htmlFor="auth-name">
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-mute"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-name"
                      name="name"
                      className="h-12 pl-11"
                      autoComplete="name"
                      minLength={2}
                      maxLength={120}
                      required
                      disabled={busy || success}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                </Field>
                <Field
                  label={t("auth.email")}
                  htmlFor="auth-email"
                  hint={t("auth.passkeyEmailHint")}
                >
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-mute"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-email"
                      type="email"
                      name="email"
                      autoComplete="email"
                      className="h-12 pl-11"
                      required
                      disabled={busy || success}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </Field>
              </>
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-brand-200/70 bg-brand-50/70 px-4 py-3.5 text-sm text-ink-2">
                <KeyRound className="mt-0.5 size-[18px] shrink-0 text-brand-600" aria-hidden="true" />
                <span className="leading-relaxed">{t("auth.passkeyZeroFields")}</span>
              </div>
            )}

            {!supported && (
              <div
                role="alert"
                className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                {t("auth.passkeyUnsupported")}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                <p>{t(error)}</p>
                {error === "err.cookies_blocked" && typeof window !== "undefined" && (
                  <a
                    className="mt-1 inline-flex items-center gap-1 font-bold underline"
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("auth.openNewTab")}
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            <Button
              type="submit"
              variant="accent"
              size="lg"
              className="w-full"
              disabled={busy || success || !supported}
              loading={busy}
              icon={
                success ? (
                  <Check className="size-[18px]" aria-hidden="true" />
                ) : (
                  <Fingerprint className="size-[18px]" aria-hidden="true" />
                )
              }
            >
              {success
                ? t("auth.passkeyConfirmed")
                : busy
                  ? t("auth.passkeyPending")
                  : mode === "register"
                    ? t("auth.passkeyCreateCta")
                    : t("auth.passkeyTitle")}
              {!busy && !success && <ArrowRight className="size-4" aria-hidden="true" />}
            </Button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-5 text-xs font-medium text-ink-2">
            <span className="inline-flex items-center gap-1">
              <Check className="size-3.5 text-mint-deep" aria-hidden="true" />
              {t("auth.passkeyNoPassword")}
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="size-3.5 text-mint-deep" aria-hidden="true" />
              {t("auth.passkeyNoCodes")}
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="size-3.5 text-mint-deep" aria-hidden="true" />
              {t("auth.passkeyDomainOnly")}
            </span>
          </div>

          <p className="mt-4 text-center text-xs leading-relaxed text-mute">
            {t("auth.passkeyPrivacy")}{" "}
            {mode === "register" && (
              <Link href="/juridisch#voorwaarden" className="font-semibold text-accent hover:underline">
                {t("auth.terms")}
              </Link>
            )}
          </p>
        </div>

        <div className="mt-5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-mute transition hover:text-accent-deep"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("auth.backHome")}
          </Link>
        </div>
      </div>
    </section>
  );
}
