"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  Mail,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Button, Field, Input } from "@/components/ui";
import { PasswordInput } from "@/components/auth/password-input";
import { CinematicGlobe } from "@/components/landing/cinematic-globe";
import {
  createAuthentikFlowClient,
  type AuthChallenge,
  type AuthFlowError,
  type FlowKind,
} from "@/lib/auth/authentik-client";
import { establishSession } from "@/lib/auth/client-session";
import { adminToken, api } from "@/lib/api-client";
import type { SessionUser } from "@/lib/types";

/**
 * Login & optional enrollment powered by Authentik's official Flow Executor API
 * via our same-origin `/api/auth/authentik/*` BFF proxy, paired with the 3D globe.
 */
export function AuthentikFlowForm({
  initialMode,
  next,
  enrollmentEnabled,
}: {
  initialMode: "login" | "register";
  next: string;
  enrollmentEnabled: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [flowKind, setFlowKind] = useState<FlowKind>(
    initialMode === "register" && enrollmentEnabled ? "enrollment" : "login",
  );
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [uidField, setUidField] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const redirectTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    };
  }, []);

  const formatFlowError = useCallback(
    (err: AuthFlowError): string => {
      switch (err.code) {
        case "csrf":
          return t("ak.errCsrf");
        case "rate-limited":
          return t("ak.errRateLimited");
        case "config":
          return t("ak.errConfig");
        case "unreachable":
          return t("ak.errUnreachable");
        case "cancelled":
          return t("ak.errCancelled");
        case "unsupported":
          return t("ak.errUnsupported");
        default:
          return err.message || t("auth.passkeyFailed");
      }
    },
    [t],
  );

  const completeLogin = useCallback(async () => {
    setCompleting(true);
    setErrorText(null);
    try {
      const result = await api<{
        ok: boolean;
        token: string;
        isAdmin?: boolean;
        adminToken?: string;
        user: SessionUser;
      }>("/api/auth/authentik/complete", {
        method: "POST",
        json: {},
        cookieOnly: true,
      });
      if (!result.token || !result.user?.id) throw new Error("invalid session");
      if (result.adminToken) adminToken.set(result.adminToken);
      else adminToken.clear();
      await establishSession(result.token, result.user);
      setSuccess(true);
      redirectTimer.current = window.setTimeout(() => {
        router.replace(next);
      }, 450);
    } catch {
      setCompleting(false);
      setErrorText(t("ak.errUnreachable"));
    }
  }, [next, router, t]);

  const applyStep = useCallback(
    (step: Awaited<ReturnType<ReturnType<typeof createAuthentikFlowClient>["start"]>>) => {
      if (step.status === "error") {
        setErrorText(formatFlowError(step.error));
        return;
      }
      const nextChallenge = step.challenge;
      const firstErr =
        nextChallenge.generalErrors[0] ?? Object.values(nextChallenge.errors).flat()[0];
      setErrorText(firstErr ?? null);
      setChallenge(nextChallenge);

      if (nextChallenge.kind === "redirect") {
        void completeLogin();
      }
    },
    [completeLogin, formatFlowError],
  );

  const startFlow = useCallback(
    async (kind: FlowKind) => {
      setLoading(true);
      setErrorText(null);
      setChallenge(null);
      setPassword("");
      setCode("");
      const client = createAuthentikFlowClient(kind);
      const step = await client.start();
      applyStep(step);
      setLoading(false);
    },
    [applyStep],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startFlow(flowKind);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [flowKind, startFlow]);

  async function submitStage(payload: Record<string, unknown>) {
    if (!challenge || busy || completing || success) return;
    setBusy(true);
    setErrorText(null);
    try {
      const client = createAuthentikFlowClient(flowKind);
      const step = await client.submit({ component: challenge.component, ...payload });
      applyStep(step);
    } catch {
      setErrorText(t("ak.errUnreachable"));
    } finally {
      setBusy(false);
    }
  }

  async function handleWebAuthnAssert() {
    if (!challenge || busy || completing || success) return;
    setBusy(true);
    setErrorText(null);
    try {
      const client = createAuthentikFlowClient(flowKind);
      // When presented inside an MFA picker (`totp` + `deviceChallenges`), tell
      // Authentik to switch to the selected WebAuthn challenge first.
      if (challenge.kind === "totp" && !challenge.webauthn) {
        const picked = challenge.deviceChallenges.find((d) => d.deviceClass === "webauthn");
        if (picked) {
          const step = await client.submit({
            component: challenge.component,
            selected_challenge: picked,
          });
          applyStep(step);
          return;
        }
      }
      const step = await client.webauthnAssert(challenge);
      applyStep(step);
    } catch {
      setErrorText(t("auth.passkeyFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleWebAuthnRegister() {
    if (!challenge || busy || completing || success) return;
    setBusy(true);
    setErrorText(null);
    try {
      const client = createAuthentikFlowClient(flowKind);
      const step = await client.webauthnRegister(challenge);
      applyStep(step);
    } catch {
      setErrorText(t("auth.passkeyFailed"));
    } finally {
      setBusy(false);
    }
  }

  function onSubmitForm(event: FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    if (challenge.kind === "identify") {
      const payload: Record<string, unknown> = { uid_field: uidField.trim() };
      if (challenge.passwordFields) payload.password = password;
      void submitStage(payload);
    } else if (challenge.kind === "password") {
      void submitStage({ password });
    } else if (challenge.kind === "totp") {
      void submitStage({ code: code.trim() });
    } else if (challenge.kind === "consent") {
      void submitStage({ token: challenge.raw.token });
    }
  }

  const hasWebAuthnOption = Boolean(
    challenge?.webauthn ||
      challenge?.deviceChallenges.some((d) => d.deviceClass === "webauthn"),
  );
  const hasTotpOption = Boolean(
    challenge?.deviceChallenges.some((d) => d.deviceClass === "totp"),
  );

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
              {t("ak.badge")}
            </span>
          </div>

          <h1 className="mt-5 text-[1.75rem] font-bold tracking-[-0.035em] text-ink">
            {challenge?.title ||
              (flowKind === "enrollment"
                ? t("auth.passkeyRegisterTitle")
                : t("auth.passkeyOnlyTitle"))}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-mute">
            {challenge?.description ||
              (flowKind === "enrollment"
                ? t("auth.passkeyRegisterSubtitle")
                : t("auth.passkeyOnlySubtitle"))}
          </p>

          {enrollmentEnabled && (
            <div
              className="mt-6 grid grid-cols-2 rounded-2xl border border-line bg-paper p-1"
              role="tablist"
              aria-label={t("auth.passkeyTabLogin")}
            >
              <button
                type="button"
                role="tab"
                aria-selected={flowKind === "login"}
                disabled={busy || completing || success}
                onClick={() => setFlowKind("login")}
                className={`min-h-10 rounded-xl text-sm font-semibold transition ${
                  flowKind === "login"
                    ? "bg-white text-ink shadow-sm"
                    : "text-mute hover:text-ink"
                }`}
              >
                {t("auth.passkeyTabLogin")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={flowKind === "enrollment"}
                disabled={busy || completing || success}
                onClick={() => setFlowKind("enrollment")}
                className={`min-h-10 rounded-xl text-sm font-semibold transition ${
                  flowKind === "enrollment"
                    ? "bg-white text-ink shadow-sm"
                    : "text-mute hover:text-ink"
                }`}
              >
                {t("auth.passkeyTabRegister")}
              </button>
            </div>
          )}

          {loading || completing || success ? (
            <div className="mt-7 flex flex-col items-center gap-3 rounded-2xl border border-line bg-paper px-5 py-8 text-center">
              {success ? (
                <Check className="size-7 text-mint-deep" aria-hidden="true" />
              ) : (
                <LoaderCircle className="size-7 animate-spin text-brand-600" aria-hidden="true" />
              )}
              <p className="text-sm font-medium text-ink-2">
                {success
                  ? t("ak.redirectNote")
                  : completing
                    ? t("ak.completing")
                    : t("ak.loading")}
              </p>
            </div>
          ) : challenge ? (
            <form onSubmit={onSubmitForm} className="mt-6 space-y-4">
              {challenge.kind === "identify" && (
                <>
                  <Field
                    label={challenge.uidField?.label || t("ak.uidLabel")}
                    htmlFor="ak-uid"
                  >
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-mute"
                        aria-hidden="true"
                      />
                      <Input
                        id="ak-uid"
                        name="uid_field"
                        type="text"
                        autoComplete="username webauthn"
                        className="h-12 pl-11"
                        required
                        autoFocus
                        disabled={busy}
                        value={uidField}
                        onChange={(e) => setUidField(e.target.value)}
                      />
                    </div>
                  </Field>
                  {challenge.passwordFields && (
                    <Field label={t("auth.password")} htmlFor="ak-password">
                      <PasswordInput
                        id="ak-password"
                        name="password"
                        autoComplete="current-password"
                        required
                        disabled={busy}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </Field>
                  )}
                </>
              )}

              {challenge.kind === "password" && (
                <Field label={t("auth.password")} htmlFor="ak-password">
                  <PasswordInput
                    id="ak-password"
                    name="password"
                    autoComplete="current-password"
                    required
                    autoFocus
                    disabled={busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
              )}

              {challenge.kind === "totp" && (
                <div className="space-y-4">
                  {(hasTotpOption || !hasWebAuthnOption) && (
                    <Field label={t("ak.totpLabel")} htmlFor="ak-code" hint={t("ak.totpHint")}>
                      <div className="relative">
                        <KeyRound
                          className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-mute"
                          aria-hidden="true"
                        />
                        <Input
                          id="ak-code"
                          name="code"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          className="h-12 pl-11 tracking-[0.18em]"
                          required
                          autoFocus
                          disabled={busy}
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                        />
                      </div>
                    </Field>
                  )}
                  {hasWebAuthnOption && (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="w-full"
                      loading={busy}
                      onClick={() => void handleWebAuthnAssert()}
                      icon={<Fingerprint className="size-[18px]" aria-hidden="true" />}
                    >
                      {t("ak.passkeyAssertTitle")}
                    </Button>
                  )}
                </div>
              )}

              {challenge.kind === "webauthn" && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-2xl border border-brand-200/70 bg-brand-50/70 px-4 py-3.5 text-sm text-ink-2">
                    <KeyRound className="mt-0.5 size-[18px] shrink-0 text-brand-600" aria-hidden="true" />
                    <span className="leading-relaxed">{t("auth.passkeyText")}</span>
                  </div>
                  <Button
                    type="button"
                    variant="accent"
                    size="lg"
                    className="w-full"
                    loading={busy}
                    onClick={() => void handleWebAuthnAssert()}
                    icon={<Fingerprint className="size-[18px]" aria-hidden="true" />}
                  >
                    {t("ak.passkeyAssertTitle")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              )}

              {challenge.kind === "webauthn_register" && (
                <div className="space-y-4">
                  <p className="text-sm leading-relaxed text-mute">
                    {t("ak.passkeyRegisterText")}
                  </p>
                  <Button
                    type="button"
                    variant="accent"
                    size="lg"
                    className="w-full"
                    loading={busy}
                    onClick={() => void handleWebAuthnRegister()}
                    icon={<Fingerprint className="size-[18px]" aria-hidden="true" />}
                  >
                    {t("ak.passkeyRegisterTitle")}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              )}

              {challenge.kind === "consent" && (
                <p className="text-sm leading-relaxed text-mute">{t("ak.consentText")}</p>
              )}

              {challenge.kind === "message" && (
                <p className="rounded-2xl border border-line bg-paper px-4 py-3 text-sm text-ink-2">
                  {String(challenge.raw.body ?? challenge.title ?? "")}
                </p>
              )}

              {challenge.kind === "unsupported" && (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {t("ak.errStage", { component: challenge.component || "unknown" })}
                </p>
              )}

              {errorText && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {errorText}
                </div>
              )}

              {(challenge.kind === "identify" ||
                challenge.kind === "password" ||
                challenge.kind === "totp" ||
                challenge.kind === "consent") && (
                <Button
                  type="submit"
                  variant="accent"
                  size="lg"
                  className="w-full"
                  loading={busy}
                  disabled={busy}
                >
                  {t("ak.consentCta")}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              )}
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              {errorText && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {errorText}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full"
                onClick={() => void startFlow(flowKind)}
                icon={<RotateCcw className="size-4" aria-hidden="true" />}
              >
                {t("ak.retry")}
              </Button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line pt-5 text-xs font-medium text-ink-2">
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
            {t("auth.passkeyPrivacy")}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-center gap-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-mute transition hover:text-accent-deep"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("auth.backHome")}
          </Link>
          {challenge && (
            <button
              type="button"
              onClick={() => void startFlow(flowKind)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute transition hover:text-accent-deep"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {t("ak.retry")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
