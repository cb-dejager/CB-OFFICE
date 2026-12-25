"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  CreditCard,
  KeyRound,
  LogIn,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useToast } from "@/components/ui/toast";
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { api, describeError } from "@/lib/api-client";
import type { SystemSettingsDto } from "@/lib/types";
import { DeutschePostCatalogue } from "@/components/admin/deutsche-post-catalogue";
import { DeutschePostDryRun } from "@/components/admin/deutsche-post-dry-run";
import { InternetmarkeFormats } from "@/components/admin/internetmarke-formats";
import { ReadinessNotice } from "@/components/admin/readiness-notice";
import { PostageDiagnostics } from "@/components/admin/postage-diagnostics";
import { InternetmarkePreview } from "@/components/admin/internetmarke-preview";

type DeutschePostField = "deutschePostClientId" | "deutschePostClientSecret" | "deutschePostUsername" | "deutschePostPassword";
const emptyDeutschePost = (): Record<DeutschePostField, string> => ({ deutschePostClientId: "", deutschePostClientSecret: "", deutschePostUsername: "", deutschePostPassword: "" });
const noDeutschePostClears = (): Record<DeutschePostField, boolean> => ({ deutschePostClientId: false, deutschePostClientSecret: false, deutschePostUsername: false, deutschePostPassword: false });

const VERIFIED_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const recentlyVerified = (value: string | null | undefined) => {
  if (!value) return false;
  const age = Date.now() - Date.parse(value);
  return Number.isFinite(age) && age >= 0 && age <= VERIFIED_AGE_MS;
};

export function AdminSettings() {
  const { t, locale } = useI18n();
  const de = locale === "de";
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testingOpenAI, setTestingOpenAI] = useState(false);
  const [testingOllama, setTestingOllama] = useState(false);
  const [testingStripe, setTestingStripe] = useState(false);
  const [testingPost, setTestingPost] = useState(false);
  const [testingMarke, setTestingMarke] = useState(false);
  const [markeResult, setMarkeResult] = useState<string | null>(null);
  const [postResult, setPostResult] = useState<string | null>(null);
  const [openAITestResult, setOpenAITestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [ollamaTestResult, setOllamaTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [stripeTestResult, setStripeTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [syncingStripe, setSyncingStripe] = useState(false);
  const [stripeSyncResult, setStripeSyncResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const [settings, setSettings] = useState<SystemSettingsDto | null>(null);

  // Form states
  const [aiProvider, setAiProvider] = useState<"openai" | "ollama">("openai");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o");
  const [ollamaModel, setOllamaModel] = useState("");
  const [deutschePost, setDeutschePost] = useState(emptyDeutschePost);
  const [clearDeutschePost, setClearDeutschePost] = useState(noDeutschePostClears);
  const [stripePublishableKey, setStripePublishableKey] = useState("");
  const [stripeSecretKey, setStripeSecretKey] = useState("");
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState("");

  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [appleClientId, setAppleClientId] = useState("");
  const [appleTeamId, setAppleTeamId] = useState("");
  const [appleKeyId, setAppleKeyId] = useState("");
  const [appleSecret, setAppleSecret] = useState("");
  const [mailFrom, setMailFrom] = useState("");
  const openaiReady = Boolean(settings?.openaiConfigured && recentlyVerified(settings.openaiVerifiedAt));
  const ollamaReady = Boolean(settings?.ollamaConfigured && recentlyVerified(settings.ollamaVerifiedAt));
  const activeAiReady = aiProvider === "ollama" ? ollamaReady : openaiReady;
  const stripeReady = Boolean(settings?.stripeConfigured && settings.stripeLiveMode && settings.stripeWebhookConfigured && recentlyVerified(settings.stripeVerifiedAt) && recentlyVerified(settings.stripeWebhookVerifiedAt));
  const smtpReady = Boolean(settings?.smtpConfigured && recentlyVerified(settings.smtpVerifiedAt));

  useEffect(() => {
    let cancelled = false;
    api<SystemSettingsDto>("/api/admin/settings")
      .then((data) => {
        if (cancelled) return;
        setSettings(data);
        setAiProvider(data.aiProvider);
        setOllamaModel(data.ollamaModel);
        setOpenaiApiKey(data.openaiApiKeyMasked);
        setOpenaiModel(data.openaiModel);
        setStripePublishableKey(data.stripePublishableKey);
        setStripeSecretKey(data.stripeSecretKeyMasked);
        setStripeWebhookSecret(data.stripeWebhookSecretMasked);
        setSmtpHost(data.smtpHost);
        setSmtpPort(data.smtpPort);
        setSmtpSecure(data.smtpSecure);
        setSmtpUser(data.smtpUser);
        setSmtpPass(data.smtpPassMasked);
        setMailFrom(data.mailFrom);
        setGoogleClientId(data.googleClientId);
        setGoogleClientSecret(data.googleClientSecretMasked);
        setAppleClientId(data.appleClientId);
        setAppleTeamId(data.appleTeamId);
        setAppleKeyId(data.appleKeyId);
        setAppleSecret(data.appleSecretMasked);
        if (data.settingsEncryptionBroken && !cancelled)
          toast.error(t("admin.encryptionBroken"));
      })
      .catch((err) => {
        if (!cancelled) toast.error(describeError(err, t));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t, toast]);

  async function testInternetmarke() {
    setTestingMarke(true);
    setMarkeResult(null);
    try {
      const result = await api<{ ok: boolean; reason?: string }>("/api/admin/settings/test-internetmarke", { method: "POST" });
      const messages: Record<string, string> = {
        not_configured: de ? "Bitte zuerst alle vier Zugangsdaten speichern." : "Sla eerst alle vier de inloggegevens op.",
        access_denied: de ? "Zugriff abgelehnt. Zugangsdaten und Freigabe der Geschäftsanwendung in der Portokasse prüfen." : "Toegang geweigerd. Controleer de gegevens en de goedkeuring van de zakelijke applicatie in de Portokasse.",
        network_error: de ? "Netzwerkfehler beim Zugriff auf INTERNETMARKE." : "Netwerkfout bij verbinding met INTERNETMARKE.",
        provider_error: de ? "INTERNETMARKE meldet einen Fehler; später erneut versuchen." : "INTERNETMARKE meldt een fout; probeer later opnieuw.",
        invalid_response: de ? "INTERNETMARKE lieferte eine ungültige Antwort." : "INTERNETMARKE gaf een ongeldig antwoord.",
      };
      setMarkeResult(result.ok ? (de ? "Portokasse-Anmeldung erfolgreich. Kein Porto gekauft oder Druck geprüft." : "Portokasse-aanmelding geslaagd. Geen porto gekocht of druk gecontroleerd.") : messages[result.reason ?? ""] ?? (de ? "Test fehlgeschlagen." : "Test mislukt."));
    } catch { setMarkeResult(de ? "Test fehlgeschlagen. Bitte später erneut versuchen." : "Test mislukt. Probeer het later opnieuw."); }
    finally { setTestingMarke(false); }
  }

  async function testPostProducts() {
    setTestingPost(true);
    setPostResult(null);
    try {
      const result = await api<{ success: boolean; count?: number; reason?: string }>("/api/admin/settings/test-deutsche-post", { method: "POST" });
      const messages: Record<string, string> = {
        not_configured: de ? "Bitte zuerst den API-Key speichern." : "Sla eerst de API-key op.",
        network_error: de ? "Netzwerkfehler: Der Server konnte die Products API nicht erreichen. DNS, ausgehende HTTPS-Verbindungen und Firewall prüfen." : "Netwerkfout: de server kon de Products API niet bereiken. Controleer DNS, uitgaand HTTPS-verkeer en firewall.",
        timeout: de ? "Zeitüberschreitung: Die Products API hat nicht rechtzeitig geantwortet. Später erneut versuchen und das Servernetzwerk prüfen." : "Time-out: de Products API antwoordde niet op tijd. Probeer later opnieuw en controleer het servernetwerk.",
        access_denied: de ? "Zugriff abgelehnt (401/403). API-Key und Freigabe für die Products API im DHL Developer Portal prüfen." : "Toegang geweigerd (401/403). Controleer de API-key en toegang tot de Products API in het DHL-developerportaal.",
        rate_limited: de ? "DHL begrenzt Anfragen (429). Später erneut versuchen." : "DHL beperkt aanvragen (429). Probeer het later opnieuw.",
        provider_error: de ? "Die Products API meldet einen Serverfehler. Später erneut versuchen." : "De Products API meldt een serverfout. Probeer het later opnieuw.",
        unexpected_status: de ? "Die Products API meldet einen unerwarteten HTTP-Status. API-Konfiguration prüfen." : "De Products API geeft een onverwachte HTTP-status. Controleer de API-configuratie.",
        unexpected_content_type: de ? "Die Products API hat keinen JSON-Inhaltstyp gemeldet." : "De Products API gaf geen JSON-contenttype terug.",
        response_too_large: de ? "Die Antwort der Products API überschreitet das Limit von 8 MiB." : "Het antwoord van de Products API overschrijdt de limiet van 8 MiB.",
        invalid_json: de ? "Die Antwort der Products API enthält kein gültiges JSON." : "Het antwoord van de Products API bevat geen geldige JSON.",
        unexpected_catalogue: de ? "Die JSON-Antwort enthält keine gültige Produktliste im erwarteten Format." : "Het JSON-antwoord bevat geen geldige productlijst in het verwachte formaat.",
        invalid_response: de ? "Das Antwortformat ist ungültig oder die Antwort ist zu groß." : "Het antwoordformaat is ongeldig of het antwoord is te groot.",
      };
      setPostResult(result.success
        ? (de ? `Products API erreichbar: ${result.count} Produkteinträge empfangen. Keine Preis-, Portokasse- oder Bestellprüfung.` : `Products API bereikbaar: ${result.count} productvermeldingen ontvangen. Geen prijs-, Portokasse- of besteltest.`)
        : messages[result.reason ?? ""] ?? (de ? "Test fehlgeschlagen." : "Test mislukt."));
    } catch {
      setPostResult(de ? "Test fehlgeschlagen. Bitte später erneut versuchen." : "Test mislukt. Probeer het later opnieuw.");
    } finally { setTestingPost(false); }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setTestResult(null);
    setPostResult(null);
    setMarkeResult(null);
    try {
      const updated = await api<SystemSettingsDto>("/api/admin/settings", {
        method: "PATCH",
        json: {
          aiProvider,
          ollamaModel: ollamaModel.trim(),
          openaiApiKey: openaiApiKey.includes("••••") ? undefined : openaiApiKey.trim(),
          openaiModel: openaiModel.trim() || undefined,
          deutschePostClientId: clearDeutschePost.deutschePostClientId ? "" : deutschePost.deutschePostClientId.trim() || undefined,
          deutschePostClientSecret: clearDeutschePost.deutschePostClientSecret ? "" : deutschePost.deutschePostClientSecret || undefined,
          deutschePostUsername: clearDeutschePost.deutschePostUsername ? "" : deutschePost.deutschePostUsername.trim() || undefined,
          deutschePostPassword: clearDeutschePost.deutschePostPassword ? "" : deutschePost.deutschePostPassword || undefined,
          stripePublishableKey: stripePublishableKey.trim() || undefined,
          stripeSecretKey: stripeSecretKey.includes("••••") ? undefined : stripeSecretKey.trim(),
          stripeWebhookSecret: stripeWebhookSecret.includes("••••") ? undefined : stripeWebhookSecret.trim(),
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: Number(smtpPort) || 587,
          smtpSecure,
          smtpUser: smtpUser.trim() || undefined,
          smtpPass: smtpPass.includes("••••") ? undefined : smtpPass,
          mailFrom: mailFrom.trim() || undefined,
          googleClientId: googleClientId.trim() || undefined,
          googleClientSecret: googleClientSecret.includes("••••") ? undefined : googleClientSecret.trim() || undefined,
          appleClientId: appleClientId.trim() || undefined,
          appleTeamId: appleTeamId.trim() || undefined,
          appleKeyId: appleKeyId.trim() || undefined,
          appleSecret: appleSecret.includes("••••") ? undefined : appleSecret.trim() || undefined,
        },
      });
      setSettings(updated);
      setAiProvider(updated.aiProvider);
      setOllamaModel(updated.ollamaModel);
      setOpenaiApiKey(updated.openaiApiKeyMasked);
      setOpenaiModel(updated.openaiModel);
      setOpenAITestResult(null);
      setOllamaTestResult(null);
      setStripeTestResult(null);
      setDeutschePost(emptyDeutschePost());
      setClearDeutschePost(noDeutschePostClears());
      setStripeSecretKey(updated.stripeSecretKeyMasked);
      setStripeWebhookSecret(updated.stripeWebhookSecretMasked);
      setSmtpPass(updated.smtpPassMasked);
      setGoogleClientSecret(updated.googleClientSecretMasked);
      setAppleSecret(updated.appleSecretMasked);
      toast.success(t("admin.settingsSaved"));
      window.dispatchEvent(new Event("postai-readiness-refresh"));
    } catch (err) {
      toast.error(describeError(err, t));
    } finally {
      setSaving(false);
    }
  }

  async function handleTestOpenAI() {
    setTestingOpenAI(true);
    setOpenAITestResult(null);
    try {
      const result = await api<{ success: boolean; message: string }>("/api/admin/settings/test-openai", { method: "POST" });
      setOpenAITestResult(result);
      if (result.success) {
        setSettings((current) => current ? { ...current, openaiVerifiedAt: new Date().toISOString() } : current);
        window.dispatchEvent(new Event("postai-readiness-refresh"));
        toast.success(result.message);
      } else toast.error(result.message);
    } catch (err) {
      toast.error(describeError(err, t));
    } finally {
      setTestingOpenAI(false);
    }
  }

  async function handleTestOllama() {
    setTestingOllama(true);
    setOllamaTestResult(null);
    try {
      const result = await api<{ success: boolean; message: string }>("/api/admin/settings/test-ollama", { method: "POST" });
      setOllamaTestResult(result);
      if (result.success) {
        setSettings((current) => current ? { ...current, ollamaVerifiedAt: new Date().toISOString() } : current);
        window.dispatchEvent(new Event("postai-readiness-refresh"));
        toast.success(result.message);
      } else toast.error(result.message);
    } catch (err) {
      toast.error(describeError(err, t));
    } finally {
      setTestingOllama(false);
    }
  }

  async function handleTestStripe() {
    setTestingStripe(true);
    setStripeTestResult(null);
    try {
      const result = await api<{ success: boolean; message: string }>("/api/admin/settings/test-stripe", { method: "POST" });
      setStripeTestResult(result);
      if (result.success) {
        setSettings((current) => current ? { ...current, stripeVerifiedAt: new Date().toISOString() } : current);
        window.dispatchEvent(new Event("postai-readiness-refresh"));
        toast.success(result.message);
      } else toast.error(result.message);
    } catch (err) {
      toast.error(describeError(err, t));
    } finally {
      setTestingStripe(false);
    }
  }

  async function handleTestSmtp() {
    setTestingSmtp(true);
    setTestResult(null);
    try {
      const res = await api<{ success: boolean; message: string }>(
        "/api/admin/settings/test-smtp",
        {
          method: "POST",
          json: { to: testEmail.trim() || undefined },
        },
      );
      setTestResult(res);
      if (res.success) {
        setSettings((current) => current ? { ...current, smtpVerifiedAt: new Date().toISOString() } : current);
        window.dispatchEvent(new Event("postai-readiness-refresh"));
        toast.success(res.message);
      } else toast.error(res.message);
    } catch (err) {
      toast.error(describeError(err, t));
    } finally {
      setTestingSmtp(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner className="size-8" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Systeem & Credentials"
        title="Systeeminstellingen"
        description="Beheer OpenAI/Ollama, Stripe, SMTP en de voorbereidende Deutsche Post-instellingen. Ollama gebruikt uitsluitend de serverinterne OLLAMA_BASE_URL; providerwissels vallen niet automatisch terug op een andere dienst."
      />
      <ReadinessNotice />

      {settings?.settingsEncryptionBroken ? (
        <p role="alert" className="rounded-xl border border-[#be123c]/30 bg-[#fff1f2] p-4 text-xs font-medium text-[#be123c]">
          {t("admin.encryptionBroken")}
        </p>
      ) : null}

      <form onSubmit={handleSave} className="space-y-8">
        <Card id="openai" className="scroll-mt-24 space-y-6 p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#6f42ec]/10 text-accent"><Sparkles className="size-5" aria-hidden /></span>
              <div>
                <h2 className="text-base font-bold text-ink">AI-provider — brief- en formulieranalyse</h2>
                <p className="mt-0.5 text-xs text-mute">De gekozen provider wordt gebruikt zonder stille fallback. Productie vereist een geslaagde verbindingstest.</p>
              </div>
            </div>
            {activeAiReady ? <Badge tone="success">Verbinding getest</Badge> : <Badge tone="warning">Test vereist</Badge>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Actieve AI-provider" htmlFor="ai-provider" hint="Deze keuze geldt voor brief- en formulieranalyse.">
              <select id="ai-provider" value={aiProvider} onChange={(event) => setAiProvider(event.target.value as "openai" | "ollama")} className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink">
                <option value="openai">OpenAI</option>
                <option value="ollama">Ollama (dezelfde host)</option>
              </select>
            </Field>
            <Field label="Ollama-modeltag" htmlFor="ollama-model" hint="Moet al op de Ollama-server staan. Gebruik een tekstmodel met JSON-output; geen automatische download.">
              <Input id="ollama-model" value={ollamaModel} onChange={(event) => setOllamaModel(event.target.value)} placeholder="model:tag" autoComplete="off" />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="OpenAI API-sleutel" htmlFor="openai-api-key" hint="Wordt versleuteld opgeslagen; nooit teruggestuurd in leesbare vorm.">
              <Input id="openai-api-key" type="password" value={openaiApiKey} onChange={(e) => setOpenaiApiKey(e.target.value)} placeholder="sk-…" autoComplete="new-password" />
            </Field>
            <Field label="Model" htmlFor="openai-model" hint="Bijvoorbeeld gpt-4o">
              <Input id="openai-model" value={openaiModel} onChange={(e) => setOpenaiModel(e.target.value)} placeholder="gpt-4o" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent underline underline-offset-2">OpenAI-sleutel aanmaken</a>
            <Button type="button" variant="outline" size="sm" loading={testingOpenAI} disabled={testingOpenAI || testingOllama || saving || !settings?.openaiConfigured} onClick={handleTestOpenAI} icon={<RefreshCw className="size-3.5" aria-hidden />}>
              Test OpenAI-verbinding
            </Button>
            <Button type="button" variant="outline" size="sm" loading={testingOllama} disabled={testingOllama || testingOpenAI || saving || !settings?.ollamaConfigured} onClick={handleTestOllama} icon={<RefreshCw className="size-3.5" aria-hidden />}>
              Test Ollama + tekst
            </Button>
          </div>
          <p className="text-xs text-mute">Sla wijzigingen onderaan eerst op. De Ollama-test controleert of het model al aanwezig is en een korte tekst-/JSON-test uitvoert; er wordt niets gedownload. Scans worden vóór de tekst-AI lokaal met OCR verwerkt.</p>
          {openAITestResult ? <p role="status" className={`rounded-xl p-3 text-xs font-medium ${openAITestResult.success ? "bg-mint text-mint-deep" : "bg-[#fff1f2] text-[#be123c]"}`}>{openAITestResult.message}</p> : null}
          {ollamaTestResult ? <p role="status" className={`rounded-xl p-3 text-xs font-medium ${ollamaTestResult.success ? "bg-mint text-mint-deep" : "bg-[#fff1f2] text-[#be123c]"}`}>{ollamaTestResult.message}</p> : null}
        </Card>

        <Card id="deutsche-post" className="scroll-mt-24 space-y-6 p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
            <div><h2 className="text-base font-bold text-ink">Deutsche Post INTERNETMARKE / Products API</h2>
              <p className="mt-1 text-xs leading-relaxed text-mute">{de ? "Zugangsdaten für das Developer-Portal und die Portokasse. Sie werden verschlüsselt gespeichert und nicht wieder angezeigt." : "Gegevens voor het developerportaal en de Portokasse. Ze worden versleuteld opgeslagen en niet opnieuw getoond."}</p></div>
            <Badge tone="warning">{de ? "Keine Bestellanbindung" : "Geen bestelkoppeling"}</Badge>
          </div>
          <p className="text-sm leading-relaxed text-mute">{de ? "Nur vorbereitende Einstellungen: Es besteht noch keine Verbindung zu Bestellungen. Es werden keine Portomarken gekauft. Eine Entwickler-Portokasse ist keine Produktions-Umgebung; die Geschäftsanwendung muss im jeweiligen Portokasse-Konto freigegeben sein." : "Alleen voorbereidende instellingen: er is nog geen koppeling met bestellingen. Er worden geen postzegels gekocht. Een ontwikkel-Portokasse is niet voor productie; de zakelijke applicatie moet in de betreffende Portokasse zijn goedgekeurd."}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {([
              { key: "deutschePostClientId", label: "API client ID / API key", configured: settings?.deutschePostClientIdConfigured, hint: de ? "Aus dem DHL Developer Portal; auch für Products API." : "Uit het DHL-developerportaal; ook voor de Products API." },
              { key: "deutschePostClientSecret", label: "API client secret", configured: settings?.deutschePostClientSecretConfigured, hint: de ? "Das Secret zur API-App." : "Het secret bij de API-app." },
              { key: "deutschePostUsername", label: de ? "Portokasse-Benutzername" : "Portokasse-gebruikersnaam", configured: settings?.deutschePostUsernameConfigured, hint: de ? "Zugang zur freigegebenen Portokasse." : "Login voor de goedgekeurde Portokasse." },
              { key: "deutschePostPassword", label: de ? "Portokasse-Passwort" : "Portokasse-wachtwoord", configured: settings?.deutschePostPasswordConfigured, hint: de ? "Laut API-Spezifikation maximal 22 Zeichen." : "Volgens de API-specificatie maximaal 22 tekens." },
            ] as const).map(({ key, label, configured, hint }) => <div key={key} className="space-y-2">
              <Field label={label} htmlFor={key} hint={hint}>
                <Input id={key} type="password" autoComplete="new-password" maxLength={key === "deutschePostPassword" ? 22 : key === "deutschePostClientSecret" ? 1000 : 255} value={deutschePost[key]} disabled={saving || clearDeutschePost[key]} onChange={(event) => setDeutschePost((current) => ({ ...current, [key]: event.target.value }))} placeholder={configured ? (de ? "Gespeichert – leer lassen zum Behalten" : "Opgeslagen – leeg laten om te behouden") : (de ? "Nicht gespeichert" : "Niet opgeslagen")} />
              </Field>
              {configured && <label className="flex items-center gap-2 text-xs text-mute"><input type="checkbox" checked={clearDeutschePost[key]} disabled={saving} onChange={(event) => setClearDeutschePost((current) => ({ ...current, [key]: event.target.checked }))} />{de ? `${label} beim Speichern löschen` : `${label} verwijderen bij opslaan`}</label>}
            </div>)}
          </div>
          <p className="text-xs text-mute">{de ? "Leere Felder behalten vorhandene Werte; zum Entfernen das jeweilige Kontrollkästchen markieren und unten speichern. Vor dem Test Änderungen speichern. Der Test verwendet nur den gespeicherten API-Key und prüft weder Portokasse noch Tarife für eine Bestellung." : "Lege velden behouden bestaande waarden; vink voor verwijderen het betreffende vakje aan en sla onderaan op. Sla wijzigingen vóór de test op. De test gebruikt alleen de opgeslagen API-key en controleert geen Portokasse of tarieven voor een bestelling."}</p>
          <Button type="button" variant="secondary" disabled={testingPost || saving || !settings?.deutschePostClientIdConfigured} onClick={testPostProducts}>{testingPost ? (de ? "Test läuft…" : "Testen…") : (de ? "Products API testen" : "Products API testen")}</Button>
          {postResult && <p role="status" className="text-sm text-mute">{postResult}</p>}
          <div className="space-y-2">
            <Button type="button" variant="secondary" disabled={testingMarke || saving || !settings?.deutschePostClientIdConfigured || !settings?.deutschePostClientSecretConfigured || !settings?.deutschePostUsernameConfigured || !settings?.deutschePostPasswordConfigured} onClick={testInternetmarke}>{testingMarke ? (de ? "Anmeldung wird geprüft…" : "Aanmelding controleren…") : (de ? "Portokasse-Anmeldung testen" : "Portokasse-aanmelding testen")}</Button>
            <p className="text-xs text-mute">{de ? "Nur Anmeldung mit den gespeicherten Daten; kein Kauf. Vorher Änderungen speichern." : "Alleen aanmelden met de opgeslagen gegevens; geen aankoop. Sla wijzigingen eerst op."}</p>
            {markeResult && <p role="status" className="text-sm text-mute">{markeResult}</p>}
          </div>
          <InternetmarkeFormats key={`formats-${settings?.updatedAt ?? "unconfigured"}`} de={de} disabled={saving || !settings?.deutschePostClientIdConfigured || !settings?.deutschePostClientSecretConfigured || !settings?.deutschePostUsernameConfigured || !settings?.deutschePostPasswordConfigured} />
          <InternetmarkePreview key={`preview-${settings?.updatedAt ?? "unconfigured"}`} de={de} disabled={saving || !settings?.deutschePostClientIdConfigured || !settings?.deutschePostClientSecretConfigured || !settings?.deutschePostUsernameConfigured || !settings?.deutschePostPasswordConfigured} />
          <PostageDiagnostics de={de} />
          <DeutschePostCatalogue de={de} disabled={saving || !settings?.deutschePostClientIdConfigured} />
          <DeutschePostDryRun de={de} disabled={saving || !settings?.deutschePostClientIdConfigured} />
        </Card>

        {/* Stripe Configuration */}
        <Card id="stripe" className="scroll-mt-24 space-y-6 p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#6f42ec]/10 text-accent">
                <CreditCard className="size-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink">
                  Stripe Betalingen (iDEAL, PayPal, SEPA, Cards)
                </h2>
                <p className="mt-0.5 text-xs text-mute">
                  Activeer iDEAL, PayPal en SEPA in je Stripe Dashboard en vul
                  hier je API-keys in.
                </p>
              </div>
            </div>
            {stripeReady ? <Badge tone="success"><CheckCircle2 className="size-3.5" aria-hidden />Getest & actief</Badge> : <Badge tone="warning">{!settings?.stripeConfigured ? "Configuratie ontbreekt" : !settings.stripeLiveMode ? "Live-sleutel vereist (sk_live_)" : "Webhook-test ontbreekt"}</Badge>}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Stripe Publishable Key (optioneel)"
              htmlFor="stripe-pub-key"
              hint="Begint met pk_live_ of pk_test_"
            >
              <Input
                id="stripe-pub-key"
                value={stripePublishableKey}
                onChange={(e) => setStripePublishableKey(e.target.value)}
                placeholder="pk_test_..."
                autoComplete="off"
              />
            </Field>

            <Field
              label="Stripe Secret Key"
              htmlFor="stripe-secret-key"
              hint="Begint met sk_live_ of sk_test_"
            >
              <Input
                id="stripe-secret-key"
                type="password"
                value={stripeSecretKey}
                onChange={(e) => setStripeSecretKey(e.target.value)}
                placeholder="sk_test_..."
                autoComplete="off"
              />
            </Field>

            <Field
              label="Stripe Webhook Signing Secret"
              htmlFor="stripe-webhook-secret"
              className="sm:col-span-2"
              hint="Begint met whsec_ — te vinden onder Developers > Webhooks in Stripe"
            >
              <Input
                id="stripe-webhook-secret"
                type="password"
                value={stripeWebhookSecret}
                onChange={(e) => setStripeWebhookSecret(e.target.value)}
                placeholder="whsec_..."
                autoComplete="off"
            />
          </Field>
          </div>
          <div className="rounded-2xl border border-line bg-paper p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Webhook-ontvangst testen</p>
                <p className="mt-1 text-xs text-mute">Endpoint: <code>https://postai.collabrains.nl/api/stripe/webhook</code></p>
                <p className="mt-1 text-xs text-mute">Benodigde events: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired en customer.subscription.created/updated/deleted.</p>
              </div>
              <a href="https://dashboard.stripe.com/webhooks" target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent underline underline-offset-2">Open Stripe Webhooks</a>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" loading={testingStripe} disabled={testingStripe || saving || !settings?.stripeConfigured || !settings?.stripeWebhookConfigured} onClick={handleTestStripe} icon={<RefreshCw className="size-3.5" aria-hidden />}>
                Test Stripe API en webhookinstellingen
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={syncingStripe}
                disabled={syncingStripe || saving || !settings?.stripeConfigured}
                onClick={async () => {
                  setSyncingStripe(true);
                  setStripeSyncResult(null);
                  try {
                    const res = await api<{ ok: boolean; created: string[]; existing: string[]; promoCodes: Array<{ code: string; status: string }> }>(
                      "/api/admin/settings/sync-stripe",
                      { method: "POST" },
                    );
                    setStripeSyncResult({
                      ok: true,
                      message: `Gesynchroniseerd: ${res.created.length} nieuw, ${res.existing.length} al aanwezig · Promo: ${res.promoCodes.map((p) => `${p.code} (${p.status})`).join(", ")}`,
                    });
                  } catch (err) {
                    setStripeSyncResult({ ok: false, message: err instanceof Error ? err.message : "Synchronisatie mislukt." });
                  } finally {
                    setSyncingStripe(false);
                  }
                }}
              >
                Catalogus &amp; NIEUWJAAR2027 syncen
              </Button>
            </div>
            {stripeSyncResult ? <p role="status" className={`rounded-xl p-3 text-xs font-medium ${stripeSyncResult.ok ? "bg-mint text-mint-deep" : "bg-[#fff1f2] text-[#be123c]"}`}>{stripeSyncResult.message}</p> : null}
            {stripeTestResult ? <p role="status" className={`rounded-xl p-3 text-xs font-medium ${stripeTestResult.success ? "bg-mint text-mint-deep" : "bg-[#fff1f2] text-[#be123c]"}`}>{stripeTestResult.message}</p> : null}
            <p className="text-xs text-mute">Sla wijzigingen onderaan eerst op. Na de instellingstest stuur je in Stripe een testevent naar deze endpoint. De status wordt pas groen nadat PostAI een geldig ondertekend, ondersteund event heeft verwerkt.</p>
          </div>
        </Card>

        {/* SMTP Mailserver Configuration */}
        <Card id="smtp" className="scroll-mt-24 space-y-6 p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-mint text-mint-deep">
                <Mail className="size-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink">
                  Uitgaande Mailserver (SMTP)
                </h2>
                <p className="mt-0.5 text-xs text-mute">
                  Wordt gebruikt voor het versturen van gratis e-mails met
                  ingevulde formulieren en brief-PDF&apos;s.
                </p>
              </div>
            </div>
            {smtpReady ? <Badge tone="success"><CheckCircle2 className="size-3.5" aria-hidden />Testmail verzonden</Badge> : <Badge tone="warning">{settings?.smtpConfigured ? "Testmail vereist" : "Configuratie ontbreekt"}</Badge>}
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <Field
              label="SMTP Server Host"
              htmlFor="smtp-host"
              className="sm:col-span-2"
            >
              <Input
                id="smtp-host"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.resend.com of mail.postai.app"
                autoComplete="off"
              />
            </Field>

            <Field label="Poort" htmlFor="smtp-port">
              <Input
                id="smtp-port"
                type="number"
                value={smtpPort}
                onChange={(e) => setSmtpPort(Number(e.target.value))}
                placeholder="587"
              />
            </Field>

            <Field label="Gebruikersnaam" htmlFor="smtp-user">
              <Input
                id="smtp-user"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="resend / postmaster@..."
                autoComplete="off"
              />
            </Field>

            <Field label="Wachtwoord / API Key" htmlFor="smtp-pass">
              <Input
                id="smtp-pass"
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder="re_••••••••"
                autoComplete="off"
              />
            </Field>

            <Field label="Afzender (MAIL_FROM)" htmlFor="mail-from">
              <Input
                id="mail-from"
                value={mailFrom}
                onChange={(e) => setMailFrom(e.target.value)}
                placeholder="PostAI <noreply@postai.app>"
              />
            </Field>

            <div className="sm:col-span-3 flex items-center gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                  className="size-4 rounded border-line accent-accent"
                />
                SSL/TLS Forceren (Secure connectie — meestal aangevinkt bij
                poort 465)
              </label>
            </div>
          </div>

          {/* Test connection row */}
          <div className="rounded-2xl border border-line bg-paper p-4 space-y-3">
            <p className="text-xs font-semibold text-ink">Verbinding testen</p>
            <p className="text-xs text-mute">Sla SMTP-wijzigingen onderaan eerst op. De test verstuurt een echte e-mail naar het opgegeven adres.</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex-1">
                <Input
                  id="test-email-target"
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="Vereist: jouw e-mailadres voor de testmail"
                  className="h-10 text-xs sm:text-sm"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={testingSmtp}
                disabled={testingSmtp || !settings?.smtpConfigured || !testEmail.trim()}
                onClick={handleTestSmtp}
                icon={<RefreshCw className="size-3.5" aria-hidden />}
              >
                Test Verbinding & Stuur Testmail
              </Button>
            </div>

            {testResult ? (
              <p
                className={`text-xs font-medium p-2.5 rounded-xl ${testResult.success ? "bg-mint text-mint-deep" : "bg-[#fff1f2] text-[#be123c]"}`}
              >
                {testResult.message}
              </p>
            ) : null}
          </div>
        </Card>

        {/* Google & Apple social login */}
        <Card id="social-login" className="scroll-mt-24 space-y-6 p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#6f42ec]/10 text-accent">
                <LogIn className="size-5" aria-hidden />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink">
                  Inloggen met Google &amp; Apple
                </h2>
                <p className="mt-0.5 text-xs text-mute">
                  Vul de API-credentials in om knoppen op het inlogscherm te
                  activeren. Google: OAuth-client uit de Google Cloud Console.
                  Apple: Service ID, Team ID, Key ID en het .p8-sleutelbestand
                  uit het Apple Developer portal.
                </p>
              </div>
            </div>
            {settings?.googleLoginConfigured || settings?.appleLoginConfigured ? (
              <Badge tone="success"><CheckCircle2 className="size-3.5" aria-hidden />Actief</Badge>
            ) : (
              <Badge tone="warning">Nog niet geconfigureerd</Badge>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Google Client ID" htmlFor="google-client-id">
              <Input
                id="google-client-id"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
                placeholder="1234567890-abcdef.apps.googleusercontent.com"
                autoComplete="off"
              />
            </Field>
            <Field label="Google Client Secret" htmlFor="google-client-secret">
              <Input
                id="google-client-secret"
                type="password"
                value={googleClientSecret}
                onChange={(e) => setGoogleClientSecret(e.target.value)}
                placeholder="GOCSPX-••••••••"
                autoComplete="off"
              />
            </Field>

            <Field label="Apple Client ID (Service ID)" htmlFor="apple-client-id">
              <Input
                id="apple-client-id"
                value={appleClientId}
                onChange={(e) => setAppleClientId(e.target.value)}
                placeholder="nl.collabrains.postai"
                autoComplete="off"
              />
            </Field>
            <Field label="Apple Team ID" htmlFor="apple-team-id">
              <Input
                id="apple-team-id"
                value={appleTeamId}
                onChange={(e) => setAppleTeamId(e.target.value)}
                placeholder="ABCDE12345"
                autoComplete="off"
              />
            </Field>
            <Field label="Apple Key ID" htmlFor="apple-key-id">
              <Input
                id="apple-key-id"
                value={appleKeyId}
                onChange={(e) => setAppleKeyId(e.target.value)}
                placeholder="XYZ1234567"
                autoComplete="off"
              />
            </Field>
            <Field
              label="Apple Secret (.p8 private key)"
              htmlFor="apple-secret"
              hint="Volledige inhoud van het .p8-bestand plakken"
            >
              <Input
                id="apple-secret"
                type="password"
                value={appleSecret}
                onChange={(e) => setAppleSecret(e.target.value)}
                placeholder="-----BEGIN PRIVATE KEY-----"
                autoComplete="off"
              />
            </Field>
          </div>

          <p className="text-xs text-mute">
            Na het opslaan verschijnen de knoppen &quot;Doorgaan met Google&quot;
            en &quot;Doorgaan met Apple&quot; direct op het inlogscherm. De
            callbacks staan op /api/auth/google/callback en
            /api/auth/apple/callback — register die bij de respectieve
            providers als redirect URI.
          </p>
        </Card>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            type="submit"
            size="lg"
            variant="primary"
            loading={saving}
            icon={<KeyRound className="size-4" aria-hidden />}
          >
            Instellingen Opslaan in Database
          </Button>
        </div>
      </form>
    </div>
  );
}
