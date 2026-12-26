/**
 * Shared PostAI mail layout — every outbound mail (documents, test mails,
 * notifications) wraps its content in this one brand style: accent bar,
 * wordmark, readable type, service note. Inline styles only, so it renders in
 * Gmail, Outlook and Apple Mail without external CSS.
 */

import { COMPANY_LEGAL } from "@/config/company";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function paragraphsHtml(paragraphs: string[]): string {
  return paragraphs
    .map((paragraph) =>
      `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${escapeHtml(paragraph)
        .replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
}

export function brandEmailHtml(input: {
  title: string;
  paragraphs: string[];
  note?: string;
  locale?: "nl" | "de";
  action?: { label: string; href: string };
  unsubscribe?: { label: string; href: string };
  includeLegalFooter?: boolean;
}): string {
  const note = input.note ?? "PostAI";
  const locale = input.locale === "de" ? "de" : "nl";
  let actionHtml = "";
  if (input.action) {
    try {
      const actionUrl = new URL(input.action.href);
      if ((actionUrl.protocol === "https:" || actionUrl.protocol === "http:") && !actionUrl.username && !actionUrl.password) {
        actionHtml = `<p style="margin:20px 0 22px;"><a href="${escapeHtml(actionUrl.href)}" style="display:inline-block;border-radius:999px;background:#6f42ec;padding:12px 20px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">${escapeHtml(input.action.label)}</a></p>`;
      }
    } catch {
      // Do not create a broken or unsafe link from an incomplete app URL.
    }
  }
  let unsubscribeHtml = "";
  if (input.unsubscribe) {
    try {
      const unsubscribeUrl = new URL(input.unsubscribe.href);
      if ((unsubscribeUrl.protocol === "https:" || unsubscribeUrl.protocol === "http:") && !unsubscribeUrl.username && !unsubscribeUrl.password) {
        unsubscribeHtml = `<p style="margin:8px 0 0;font-size:12px;line-height:1.5;"><a href="${escapeHtml(unsubscribeUrl.href)}" style="color:#5b32d6;text-decoration:underline;">${escapeHtml(input.unsubscribe.label)}</a></p>`;
      }
    } catch {
      // Marketing mail is not sent with an invalid or unsafe opt-out link.
    }
  }
  const legalFooterHtml = input.includeLegalFooter
    ? `<p style="margin:10px 0 0;font-size:11.5px;line-height:1.6;color:#6e6b77;">
            ${escapeHtml(COMPANY_LEGAL.brandName)} · <a href="mailto:${escapeHtml(COMPANY_LEGAL.supportEmail)}" style="color:#5b32d6;text-decoration:underline;">${escapeHtml(COMPANY_LEGAL.supportEmail)}</a> (${escapeHtml(COMPANY_LEGAL.responseSla[locale])})<br>
            <a href="${escapeHtml(COMPANY_LEGAL.domain)}/impressum" style="color:#6e6b77;text-decoration:underline;">Impressum</a> ·
            <a href="${escapeHtml(COMPANY_LEGAL.domain)}/datenschutz" style="color:#6e6b77;text-decoration:underline;">Datenschutz</a> ·
            <a href="${escapeHtml(COMPANY_LEGAL.domain)}/agb" style="color:#6e6b77;text-decoration:underline;">AGB</a> ·
            <a href="${escapeHtml(COMPANY_LEGAL.domain)}/widerrufsrecht" style="color:#6e6b77;text-decoration:underline;">Widerrufsrecht</a>
          </p>`
    : "";
  return `<!doctype html>
<html lang="${locale}">
<body style="margin:0;padding:0;background:#f4f5fb;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fb;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;border:1px solid #e6e8f2;overflow:hidden;">
        <tr><td style="background:#6f42ec;padding:16px 26px;">
          <span style="font:800 17px/1 Arial,Helvetica,sans-serif;color:#ffffff;letter-spacing:-0.02em;">CollaBrains&nbsp;PostAI</span>
        </td></tr>
        <tr><td style="padding:26px 26px 8px;">
          <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#151f3d;">${escapeHtml(input.title)}</h1>
          ${paragraphsHtml(input.paragraphs)}
          ${actionHtml}
        </td></tr>
        <tr><td style="padding:14px 26px 26px;">
          <p style="margin:14px 0 0;padding-top:14px;border-top:1px solid #eef0f8;font-size:12.5px;line-height:1.5;color:#8a90a6;">${escapeHtml(note)}</p>
          ${legalFooterHtml}
          ${unsubscribeHtml}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
