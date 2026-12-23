import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientProfiles, contacts, deadlines, emailLeads, letters, orders, personalProfiles, uploadedLetterDrafts, uploadedLetterSnapshots, uploadedLetterPreviews, postalPostageJobs, users, portalApplications, portalAppointments, portalCases, portalDocuments, portalEvents, portalMessages } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { decryptStoredSecret } from "@/lib/secure-settings";
import { decryptDocumentBytes } from "@/lib/secure-document";

export const dynamic = "force-dynamic";

/**
 * GET /api/privacy/export
 * AVG/DSGVO right of access + data portability: everything PostAI stores about the
 * account, as a downloadable JSON file. The personal profile is decrypted only
 * for this authenticated export response; its database payload remains encrypted.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);

  const [account] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      plan: users.plan,
      shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
      tipsEmailsEnabled: users.tipsEmailsEnabled,
      campaignEmailsEnabled: users.campaignEmailsEnabled,
      preferredLocale: users.preferredLocale,
      marketingConsentAt: users.marketingConsentAt,
      marketingWithdrawnAt: users.marketingWithdrawnAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const [letterRows, contactRows, profileRows, personalProfileRows, orderRows, deadlineRows, draftRows, snapshotRows, previewRows, postageJobRows, marketingEmailLeads] = await Promise.all([
    db.select().from(letters).where(eq(letters.userId, user.id)).orderBy(desc(letters.updatedAt)),
    db.select().from(contacts).where(eq(contacts.userId, user.id)),
    db.select().from(clientProfiles).where(eq(clientProfiles.userId, user.id)),
    db.select({ encryptedData: personalProfiles.encryptedData }).from(personalProfiles).where(eq(personalProfiles.userId, user.id)).limit(1),
    db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.createdAt)),
    db.select().from(deadlines).where(eq(deadlines.userId, user.id)),
    db.select().from(uploadedLetterDrafts).where(eq(uploadedLetterDrafts.userId, user.id)).orderBy(desc(uploadedLetterDrafts.createdAt)),
    db.select({ snapshot: uploadedLetterSnapshots }).from(uploadedLetterSnapshots).innerJoin(uploadedLetterDrafts, eq(uploadedLetterSnapshots.draftId, uploadedLetterDrafts.id)).where(eq(uploadedLetterDrafts.userId, user.id)),
    db.select({ preview: uploadedLetterPreviews }).from(uploadedLetterPreviews).innerJoin(uploadedLetterDrafts, eq(uploadedLetterPreviews.draftId, uploadedLetterDrafts.id)).where(eq(uploadedLetterDrafts.userId, user.id)),
    db.select({ job: postalPostageJobs }).from(postalPostageJobs).innerJoin(orders, eq(postalPostageJobs.orderId, orders.id)).where(eq(orders.userId, user.id)),
    db.select({
      id: emailLeads.id,
      locale: emailLeads.locale,
      source: emailLeads.source,
      tipsEmailsEnabled: emailLeads.tipsEmailsEnabled,
      campaignEmailsEnabled: emailLeads.campaignEmailsEnabled,
      consentVersion: emailLeads.consentVersion,
      confirmationRevision: emailLeads.confirmationRevision,
      consentedAt: emailLeads.consentedAt,
      confirmedAt: emailLeads.confirmedAt,
      unsubscribedAt: emailLeads.unsubscribedAt,
      createdAt: emailLeads.createdAt,
      updatedAt: emailLeads.updatedAt,
    }).from(emailLeads).where(eq(emailLeads.email, user.email.trim().toLowerCase())),
  ]);

  let personalProfile: unknown = null;
  try {
    const encryptedData = personalProfileRows[0]?.encryptedData;
    if (encryptedData) {
      const plaintext = decryptStoredSecret(encryptedData);
      if (!plaintext) throw new Error("empty_profile");
      personalProfile = JSON.parse(plaintext);
    }
  } catch {
    return apiError("profile_unavailable", 503);
  }

  let uploadedLetterDraftExports: unknown[];
  let uploadedLetterPreviewExports: unknown[];
  try {
    uploadedLetterDraftExports = draftRows.map(({ pdfData, ...draft }) => {
      const bytes = decryptDocumentBytes(pdfData);
      if (bytes.byteLength !== draft.pdfSize || createHash("sha256").update(bytes).digest("hex") !== draft.sha256) throw new Error("document_integrity_error");
      return { ...draft, pdfBase64: bytes.toString("base64") };
    });
    uploadedLetterPreviewExports = previewRows.map(({ preview: { pdfData, ...preview } }) => {
      const bytes = decryptDocumentBytes(pdfData);
      if (bytes.byteLength !== preview.pdfSize || createHash("sha256").update(bytes).digest("hex") !== preview.sha256) throw new Error("document_integrity_error");
      return { ...preview, pdfBase64: bytes.toString("base64") };
    });
  } catch {
    return apiError("document_unavailable", 503);
  }

  const portalRows = await Promise.all([
    db.select().from(portalCases).where(eq(portalCases.userId, user.id)),
    db.select().from(portalApplications).where(eq(portalApplications.userId, user.id)),
    db.select().from(portalEvents).where(eq(portalEvents.userId, user.id)),
    db.select().from(portalMessages).where(eq(portalMessages.userId, user.id)),
    db.select().from(portalDocuments).where(eq(portalDocuments.userId, user.id)),
    db.select().from(portalAppointments).where(eq(portalAppointments.userId, user.id)),
  ]);
  const [cases, applications, history, messages, documents, appointments] = portalRows;
  let portalDocumentExports: unknown[];
  try {
    portalDocumentExports = documents.map(({ data, ...document }) => ({ ...document, contentBase64: decryptDocumentBytes(data).toString("base64") }));
  } catch {
    return apiError("document_unavailable", 503);
  }

  return NextResponse.json(
    {
      portal: { cases, applications, history, messages, documents: portalDocumentExports, appointments },
      exportedAt: new Date().toISOString(),
      generator: "PostAI — AVG/DSGVO export",
      note:
        "Dit bestand bevat alle gegevens die PostAI over jouw account bewaart, inclusief het versleuteld opgeslagen persoonlijke profiel.",
      personalProfile,
      account,
      letters: letterRows,
      contacts: contactRows,
      clientProfiles: profileRows,
      orders: orderRows,
      postalPostageJobs: postageJobRows.map(({ job }) => job),
      marketingEmailLeads,
      deadlines: deadlineRows,
      // JSON has no binary type. Base64 preserves the original plaintext PDF bytes for portability.
      uploadedLetterSnapshots: snapshotRows.map(({ snapshot }) => snapshot),
      uploadedLetterPreviews: uploadedLetterPreviewExports,
      uploadedLetterDrafts: uploadedLetterDraftExports,
    },
    {
      headers: {
        "Content-Disposition": `attachment; filename="postai-export-${user.id.slice(0, 8)}.json"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
