/**
 * Braini, rule based. It only composes sentences from the signed-in user's own
 * records and fixed guidance. No language model is involved, so it cannot invent
 * a submission, a decision or a date. It performs no actions.
 */
import { APPLICATION_TYPES, STATUS, formatDateTime, formatDay, isEditable, missingItems, type ApplicationDto, type PortalSnapshot } from "./model";

export type BrainiSource = { label: string; detail: string; href: string };
export type BrainiAnswer = {
  intent: "action" | "decision" | "legal" | "human" | "missing" | "status" | "guide" | "dates" | "documents" | "messages" | "unknown";
  paragraphs: string[];
  sources: BrainiSource[];
  humanCheck: boolean;
  offerHandover: boolean;
  links: { label: string; href: string }[];
};

const has = (text: string, pattern: RegExp) => pattern.test(text);

export function askBraini(question: string, snapshot: PortalSnapshot, applicationId?: string): BrainiAnswer {
  const q = question.toLocaleLowerCase("de-DE").trim();
  const focused = snapshot.applications.find((item) => item.id === applicationId);
  const relevant = focused ? [focused] : snapshot.applications;
  const base: BrainiAnswer = { intent: "unknown", paragraphs: [], sources: [], humanCheck: false, offerHandover: false, links: [] };

  const title = (item: ApplicationDto) => {
    const reference = snapshot.cases.find((c) => c.id === item.caseId)?.reference;
    return `${APPLICATION_TYPES[item.type].title}${reference ? ` (${reference})` : ""}`;
  };
  const sourceFor = (item: ApplicationDto): BrainiSource => ({
    label: title(item),
    detail: `Status: ${STATUS[item.status].label} · Stand: ${formatDateTime(item.updatedAt)}`,
    href: `/portal/anfragen/${item.id}`,
  });
  const statusLines = () => relevant.slice(0, 5).map((item) => `${title(item)}: „${STATUS[item.status].label}“. ${STATUS[item.status].meaning}`);
  const withStatus = (answer: BrainiAnswer, intro: string): BrainiAnswer => ({
    ...answer,
    paragraphs: [intro, ...(relevant.length ? statusLines() : ["In Ihrem Konto ist keine Anfrage gespeichert."])],
    sources: relevant.slice(0, 5).map(sourceFor),
  });

  // 1. Requests to act. Braini never acts.
  if (has(q, /\b(reich|sende|schick|stell)\w*\b.*\b(ein|ab|für mich)\b|\b(absenden|einreichen)\b.*\bfür mich\b|^(sende|reiche|schicke|lösche|ändere|bestätige)\b/)) {
    return withStatus({ ...base, intent: "action", links: [{ label: "Meine Anfragen öffnen", href: "/portal/anfragen" }] },
      "Ich kann nichts absenden, ändern oder bestätigen. Das tun nur Sie selbst mit der Schaltfläche „Verbindlich an CollaBrains senden“. Dies ist der gespeicherte Stand:");
  }
  // 2. Decisions and predictions.
  if (has(q, /genehmig|bewillig|zugesag|anerkannt|abgelehnt|bekomme ich|werde ich .*(erhalten|bekommen)|erfolgsaussicht|chance/)) {
    return withStatus({ ...base, intent: "decision", humanCheck: true, offerHandover: true },
      "Ich kann keine Genehmigung oder Bewilligung bestätigen und nichts vorhersagen. CollaBrains entscheidet nicht über Leistungen; das tut nur die zuständige Stelle mit einem eigenen Bescheid. Bei CollaBrains ist gespeichert:");
  }
  // 3. Legal assessment.
  if (has(q, /widerspruch|einspruch|klage|klagen|rechtlich|rechtmäßig|anwalt|anspruch|gesetz|rechtsberatung/)) {
    return { ...base, intent: "legal", humanCheck: true, offerHandover: true, paragraphs: [
      "Ich gebe keine Rechtsberatung und berechne keine gesetzlichen Fristen.",
      "Prüfen Sie die Rechtsbehelfsbelehrung in Ihrem Schreiben sofort und wenden Sie sich an eine Rechtsanwältin, einen Rechtsanwalt oder eine anerkannte Beratungsstelle. Warten Sie dafür nicht auf eine Antwort von CollaBrains.",
    ] };
  }
  // 4. A human.
  if (has(q, /mitarbeit|mensch|person|jemand|beraterin|berater\b|rückruf|anrufen|telefon|beschwer/)) {
    return { ...base, intent: "human", offerHandover: true, paragraphs: [
      "Sie können Ihre Frage an eine Person bei CollaBrains weitergeben. Sie erscheint in Ihrem Postfach; die Antwort kommt ebenfalls dorthin. Eine feste Antwortzeit kann ich nicht zusagen.",
    ], links: [{ label: "Rückruf anfordern", href: "/portal/anfragen/neu?type=gespraech" }] };
  }
  // 5. Missing information.
  if (has(q, /fehl|vollständig|noch brauch|noch benötig|was muss ich (noch )?(tun|machen|ergänzen)/)) {
    const open = relevant.filter((item) => isEditable(item.status));
    if (!open.length) return withStatus({ ...base, intent: "missing" }, "Es gibt keinen Entwurf und keine Rückfrage, bei der ich Angaben prüfen kann.");
    const paragraphs = open.slice(0, 5).map((item) => {
      const missing = missingItems(item.type, item.data, snapshot.documents.filter((d) => d.applicationId === item.id).length);
      const note = item.status === "needs_info" ? snapshot.events.filter((e) => e.applicationId === item.id && e.toStatus === "needs_info").at(-1)?.note : undefined;
      const fields = missing.length ? `Pflichtangaben, die fehlen: ${missing.map((m) => m.label).join("; ")}.` : "Alle Pflichtfelder sind ausgefüllt. Ob der Inhalt ausreicht, muss ein Mensch prüfen.";
      return `${title(item)}: ${note ? `Rückfrage von CollaBrains: „${note}“. ` : ""}${fields}`;
    });
    return { ...base, intent: "missing", humanCheck: true, paragraphs, sources: open.slice(0, 5).map(sourceFor) };
  }
  // 6. Status.
  if (has(q, /status|stand\b|bearbeit|eingereicht|eingegangen|angekommen|gesendet|wo ist|fertig|erledigt|abgeschlossen/)) {
    return withStatus({ ...base, intent: "status" }, "Dies ist der in Ihrem Konto gespeicherte Stand:");
  }
  // 7. Deadlines and appointments.
  if (has(q, /frist|termin|wann|datum/)) {
    const deadlines = snapshot.deadlines.filter((d) => !d.completed).slice(0, 5);
    const appointments = snapshot.appointments.filter((a) => a.status !== "cancelled").slice(0, 3);
    const paragraphs = [
      ...deadlines.map((d) => `Frist „${d.title}“: ${formatDay(d.dueOn)}${d.dueOn < snapshot.today ? " – das Datum ist vorbei" : ""} (selbst eingetragen).`),
      ...appointments.map((a) => a.status === "confirmed" && a.confirmedFor
        ? `Termin „${a.topic}“ ist bestätigt für ${formatDateTime(a.confirmedFor)}.`
        : `Terminwunsch „${a.topic}“ für ${formatDay(a.preferredDate)} ist noch nicht bestätigt.`),
    ];
    return { ...base, intent: "dates", humanCheck: true,
      paragraphs: paragraphs.length ? [...paragraphs, "Bitte vergleichen Sie Fristen immer mit dem Originalschreiben."] : ["Es sind keine offenen Fristen oder Termine gespeichert. Das heißt nicht, dass für Sie keine Frist läuft – prüfen Sie Ihre Schreiben."],
      sources: paragraphs.length ? [{ label: "Fristen und Termine", detail: `Stand: ${formatDay(snapshot.today)}`, href: "/portal/termine" }] : [],
      links: [{ label: "Fristen und Termine öffnen", href: "/portal/termine" }] };
  }
  // 8. Messages.
  if (has(q, /nachricht|antwort|postfach|geschrieben/)) {
    const unread = snapshot.messages.filter((m) => m.sender === "staff" && !m.readAt);
    return { ...base, intent: "messages",
      paragraphs: [unread.length ? `Sie haben ${unread.length} ungelesene Nachricht(en) von CollaBrains.` : "Es gibt keine ungelesenen Nachrichten von CollaBrains."],
      sources: unread.slice(0, 3).map((m) => ({ label: m.subject, detail: `Eingegangen: ${formatDateTime(m.createdAt)}`, href: "/portal/postfach" })),
      links: [{ label: "Postfach öffnen", href: "/portal/postfach" }] };
  }
  // 9. Documents.
  if (has(q, /dokument|hochlad|datei|unterlage|nachweis|foto|pdf/)) {
    return { ...base, intent: "documents",
      paragraphs: [
        `In Ihrem Konto sind ${snapshot.documents.length} Dokument(e) gespeichert.`,
        "Laden Sie PDF, JPG oder PNG bis 8 MB hoch – unter „Dokumente“ oder direkt in einer Anfrage. Ein hochgeladenes Dokument ist noch nicht gesendet; CollaBrains sieht es erst, wenn Sie die Anfrage absenden.",
        "Den Inhalt von Dokumenten lese und bewerte ich nicht.",
      ],
      sources: snapshot.documents.slice(0, 3).map((d) => ({ label: d.filename, detail: d.locked ? "Mit einer Anfrage gesendet" : "Noch nicht gesendet", href: "/portal/dokumente" })),
      links: [{ label: "Dokumente öffnen", href: "/portal/dokumente" }] };
  }
  // 10. Guidance.
  if (has(q, /wie (stelle|mache|gehe|beantrage|reiche|funktioniert|läuft|fange|beginne)|anfrage|antrag|beantrag|schritt|hilfe|anfang|anfangen|brief|schreiben|formular/)) {
    const definition = focused ? APPLICATION_TYPES[focused.type] : null;
    return { ...base, intent: "guide", paragraphs: [
      definition ? `So gehen Sie bei „${definition.title}“ vor:` : "So stellen Sie eine Anfrage:",
      "1. Art der Anfrage wählen. 2. Angaben ausfüllen – Sie können jederzeit als Entwurf speichern. 3. Unterlagen hinzufügen. 4. Alles auf der Prüfseite kontrollieren. 5. Verbindlich an CollaBrains senden.",
      ...(definition ? [`Pflichtangaben: ${definition.fields.filter((f) => f.required).map((f) => f.label).join("; ")}${definition.documentRequired ? "; mindestens ein Dokument" : ""}.`] : []),
    ], links: focused ? [] : [{ label: "Neue Anfrage beginnen", href: "/portal/anfragen/neu" }] };
  }

  return { ...base, offerHandover: true, paragraphs: [
    "Dazu habe ich keine verlässliche Information und möchte nichts raten.",
    "Ich kann Ihnen den Stand Ihrer Anfragen zeigen, fehlende Angaben nennen, den Ablauf erklären oder Ihre Frage an eine Person weitergeben.",
  ] };
}
