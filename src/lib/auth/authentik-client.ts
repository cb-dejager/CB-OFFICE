/**
 * Browser-side Authentik Flow Executor client.
 *
 * Adapted directly from the CollaBrains globe reference (`src/auth/authentik.ts`),
 * routed through our same-origin `/api/auth/authentik/*` BFF endpoints so there
 * are zero CORS, SameSite, or client-readable CSRF issues behind Traefik/Dokploy.
 */

export type ChallengeKind =
  | "identify"
  | "password"
  | "totp"
  | "webauthn"
  | "webauthn_register"
  | "consent"
  | "redirect"
  | "message"
  | "loading"
  | "unsupported";

export interface DeviceChallenge {
  deviceClass: "totp" | "webauthn" | "duo" | "other";
  label?: string;
}

export interface AuthChallenge {
  kind: ChallengeKind;
  component: string;
  title?: string;
  description?: string;
  passwordFields: boolean;
  uidField?: { label?: string; placeholder?: string };
  deviceChallenges: DeviceChallenge[];
  webauthn?: Record<string, unknown>;
  webauthnRegistration?: Record<string, unknown>;
  redirectTo?: string;
  errors: Record<string, string[]>;
  generalErrors: string[];
  raw: Record<string, unknown>;
}

export type AuthErrorCode =
  | "invalid"
  | "network"
  | "unreachable"
  | "csrf"
  | "rate-limited"
  | "config"
  | "unsupported"
  | "cancelled"
  | "unknown";

export interface AuthFlowError {
  code: AuthErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
  retryAfterS?: number;
}

export type FlowStep =
  | { status: "challenge"; challenge: AuthChallenge }
  | { status: "error"; error: AuthFlowError };

export type FlowKind = "login" | "enrollment";

/** Parses Authentik's flow executor JSON response into a typed UI stage model. */
export function parseChallenge(json: Record<string, unknown>): AuthChallenge {
  const component = typeof json.component === "string" ? json.component : "";
  const flowInfo = (json.flow_info ?? {}) as Record<string, unknown>;
  const errors: Record<string, string[]> = {};
  const rawErrors = (json.response_errors ?? json.errors ?? {}) as Record<string, unknown>;

  for (const [field, value] of Object.entries(rawErrors)) {
    const list = Array.isArray(value) ? value : [value];
    const messages = list
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "string" in item) {
          return String((item as { string?: unknown }).string ?? "");
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length) errors[field] = messages;
  }

  const generalErrors = [...(errors.non_field_errors ?? [])];

  const deviceChallenges: DeviceChallenge[] = Array.isArray(json.device_challenges)
    ? (json.device_challenges as Record<string, unknown>[]).map((d) => {
        const cls = String(d.device_class ?? "").toLowerCase();
        return {
          deviceClass: cls.includes("webauthn")
            ? "webauthn"
            : cls.includes("totp")
              ? "totp"
              : cls.includes("duo")
                ? "duo"
                : "other",
          label: typeof d.name === "string" ? d.name : undefined,
        };
      })
    : [];

  let kind: ChallengeKind = "unsupported";
  if (component === "ak-stage-identification") kind = "identify";
  else if (component === "ak-stage-password") kind = "password";
  else if (component === "ak-stage-authenticator-validate") kind = "totp";
  else if (component === "ak-stage-authenticator-webauthn") kind = "webauthn_register";
  else if (component === "ak-stage-consent") kind = "consent";
  else if (component === "xak-flow-redirect") kind = "redirect";
  else if (component === "xak-flow-shell") kind = "message";
  else if (component === "ak-stage-dummy" || component === "xak-flow-loading") kind = "loading";

  // Single WebAuthn challenge inside authenticator-validate → render passkey-only button directly.
  if (
    kind === "totp" &&
    (json.webauthn_challenge ||
      (deviceChallenges.length === 1 && deviceChallenges[0].deviceClass === "webauthn"))
  ) {
    kind = "webauthn";
  }

  const pendingUser = flowInfo.pending_user as { name?: string; email?: string } | undefined;
  const registration =
    json.registration && typeof json.registration === "object"
      ? (json.registration as Record<string, unknown>)
      : undefined;

  return {
    kind,
    component,
    title:
      typeof json.title === "string"
        ? json.title
        : typeof flowInfo.title === "string"
          ? flowInfo.title
          : undefined,
    description:
      typeof pendingUser?.email === "string" && pendingUser.email
        ? pendingUser.email
        : typeof json.pending_user === "string" && json.pending_user
          ? json.pending_user
          : undefined,
    passwordFields: json.password_fields === true,
    uidField: {
      label:
        typeof json.uid_field === "string" && json.uid_field !== "uid_field"
          ? json.uid_field
          : undefined,
    },
    deviceChallenges,
    webauthn:
      json.webauthn_challenge && typeof json.webauthn_challenge === "object"
        ? (json.webauthn_challenge as Record<string, unknown>)
        : undefined,
    webauthnRegistration: registration,
    redirectTo: typeof json.to === "string" ? json.to : undefined,
    errors,
    generalErrors,
    raw: json,
  };
}

function decodeBase64Url(value: unknown): ArrayBuffer {
  if (typeof value !== "string") throw new Error("invalid base64url");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0)).buffer;
}

function encodeBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function callFlowBff(
  flow: FlowKind,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
): Promise<FlowStep> {
  try {
    const res = await fetch(`/api/auth/authentik/flow?flow=${encodeURIComponent(flow)}`, {
      method,
      credentials: "include",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (res.status === 403) {
      return {
        status: "error",
        error: {
          code: "csrf",
          message: "csrf",
        },
      };
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After")) || 60;
      return {
        status: "error",
        error: {
          code: "rate-limited",
          message: "rate-limited",
          retryAfterS: retryAfter,
        },
      };
    }
    if (res.status === 503 || res.status === 404) {
      return {
        status: "error",
        error: {
          code: "config",
          message: "config",
        },
      };
    }

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const challenge = parseChallenge(json);
      const first = Object.values(challenge.errors).flat()[0] ?? challenge.generalErrors[0];
      return {
        status: "error",
        error: {
          code: first ? "invalid" : "unknown",
          message: first || `HTTP ${res.status}`,
          fieldErrors: challenge.errors,
        },
      };
    }
    return { status: "challenge", challenge: parseChallenge(json) };
  } catch {
    return {
      status: "error",
      error: {
        code: "unreachable",
        message: "unreachable",
      },
    };
  }
}

export function createAuthentikFlowClient(flow: FlowKind = "login") {
  return {
    start: () => callFlowBff(flow, "GET"),
    submit: (data: Record<string, unknown>) => callFlowBff(flow, "POST", data),

    /** Runs WebAuthn assertion (passkey login) for `ak-stage-authenticator-validate`. */
    async webauthnAssert(challenge: AuthChallenge): Promise<FlowStep> {
      try {
        const rawOptions = (challenge.webauthn ?? challenge.raw.webauthn_challenge) as
          | Record<string, unknown>
          | undefined;
        if (!rawOptions || typeof navigator === "undefined" || !navigator.credentials) {
          return { status: "error", error: { code: "unsupported", message: "unsupported" } };
        }
        const publicKey = { ...rawOptions } as unknown as PublicKeyCredentialRequestOptions;
        publicKey.challenge = decodeBase64Url(rawOptions.challenge);
        if (Array.isArray(rawOptions.allowCredentials)) {
          publicKey.allowCredentials = (
            rawOptions.allowCredentials as Array<Record<string, unknown>>
          ).map((cred) => ({
            ...cred,
            type: (cred.type as PublicKeyCredentialType) || "public-key",
            id: decodeBase64Url(cred.id),
          }));
        }

        const credential = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
        if (!credential) {
          return { status: "error", error: { code: "cancelled", message: "cancelled" } };
        }
        const response = credential.response as AuthenticatorAssertionResponse;
        return callFlowBff(flow, "POST", {
          component: challenge.component,
          webauthn: JSON.stringify({
            id: credential.id,
            rawId: encodeBase64Url(credential.rawId),
            type: credential.type,
            response: {
              authenticatorData: encodeBase64Url(response.authenticatorData),
              clientDataJSON: encodeBase64Url(response.clientDataJSON),
              signature: encodeBase64Url(response.signature),
              userHandle: response.userHandle ? encodeBase64Url(response.userHandle) : null,
            },
          }),
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "NotAllowedError") {
          return { status: "error", error: { code: "cancelled", message: "cancelled" } };
        }
        return { status: "error", error: { code: "unknown", message: "unknown" } };
      }
    },

    /** Runs WebAuthn registration (passkey setup) for `ak-stage-authenticator-webauthn`. */
    async webauthnRegister(challenge: AuthChallenge): Promise<FlowStep> {
      try {
        const rawOptions = (challenge.webauthnRegistration ?? challenge.raw.registration) as
          | Record<string, unknown>
          | undefined;
        if (!rawOptions || typeof navigator === "undefined" || !navigator.credentials) {
          return { status: "error", error: { code: "unsupported", message: "unsupported" } };
        }
        const userObj = (rawOptions.user ?? {}) as Record<string, unknown>;
        const publicKey = {
          ...rawOptions,
          challenge: decodeBase64Url(rawOptions.challenge),
          user: {
            ...userObj,
            id: decodeBase64Url(userObj.id),
          },
          excludeCredentials: Array.isArray(rawOptions.excludeCredentials)
            ? (rawOptions.excludeCredentials as Array<Record<string, unknown>>).map((cred) => ({
                ...cred,
                type: (cred.type as PublicKeyCredentialType) || "public-key",
                id: decodeBase64Url(cred.id),
              }))
            : undefined,
        } as unknown as PublicKeyCredentialCreationOptions;

        const credential = (await navigator.credentials.create({
          publicKey,
        })) as PublicKeyCredential | null;
        if (!credential) {
          return { status: "error", error: { code: "cancelled", message: "cancelled" } };
        }
        const response = credential.response as AuthenticatorAttestationResponse;
        return callFlowBff(flow, "POST", {
          component: challenge.component,
          response: {
            id: credential.id,
            rawId: encodeBase64Url(credential.rawId),
            type: credential.type,
            response: {
              attestationObject: encodeBase64Url(response.attestationObject),
              clientDataJSON: encodeBase64Url(response.clientDataJSON),
            },
          },
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "NotAllowedError") {
          return { status: "error", error: { code: "cancelled", message: "cancelled" } };
        }
        return { status: "error", error: { code: "unknown", message: "unknown" } };
      }
    },
  };
}
