import { decryptStoredSecret, encryptStoredSecret } from "@/lib/secure-settings";

export type DocumentCipherErrorKind = "configuration" | "integrity";

/** A missing key is an operational outage; an invalid envelope is corrupt data. */
export class DocumentCipherError extends Error {
  constructor(readonly kind: DocumentCipherErrorKind, message: string) {
    super(message);
    this.name = "DocumentCipherError";
  }
}

/** Store encrypted PDF bytes in bytea using the shared, versioned AES-256-GCM envelope. */
export function encryptDocumentBytes(input: Uint8Array): Buffer {
  const base64 = Buffer.from(input).toString("base64");
  try {
    return Buffer.from(encryptStoredSecret(base64), "utf8");
  } catch (error) {
    if (error instanceof Error && /POSTAI_SETTINGS_ENCRYPTION_KEY/.test(error.message)) {
      throw new DocumentCipherError("configuration", "Document encryption key is not configured");
    }
    throw error;
  }
}

/**
 * Fail closed on plaintext or corrupt PDF data. Plaintext is deliberately not
 * treated as a legacy document: the upload tables were introduced in the same
 * migration series as encrypted writes, so they have no supported plaintext
 * backfill path. If a row is damaged, callers must not serve or print it.
 */
export function decryptDocumentBytes(stored: Uint8Array): Buffer {
  const envelope = Buffer.from(stored).toString("utf8");
  if (!envelope.startsWith("enc:v1:")) {
    throw new DocumentCipherError("integrity", "Encrypted document envelope is missing");
  }
  const encodedKey = process.env.POSTAI_SETTINGS_ENCRYPTION_KEY;
  if (!encodedKey || !/^[a-f\d]{64}$/i.test(encodedKey)) {
    throw new DocumentCipherError("configuration", "Document encryption key is not configured");
  }

  let base64: string | null;
  try {
    base64 = decryptStoredSecret(envelope);
  } catch {
    throw new DocumentCipherError("integrity", "Encrypted document authentication failed");
  }
  if (!base64) throw new DocumentCipherError("integrity", "Encrypted document payload is empty");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.toString("base64") !== base64) {
    throw new DocumentCipherError("integrity", "Encrypted document payload is malformed");
  }
  return bytes;
}

export function documentReadFailure(
  error: unknown,
  artifact: "source" | "preview" = "source",
): { code: string; status: number } {
  if (error instanceof DocumentCipherError && error.kind === "configuration") {
    return { code: "document_unavailable", status: 503 };
  }
  return {
    code: artifact === "preview" ? "preview_integrity_error" : "source_integrity_error",
    status: 409,
  };
}
