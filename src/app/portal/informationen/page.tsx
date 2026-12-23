import Link from "next/link";
import { PageHeader, Card, Notice } from "@/components/portal/ui";
import { DISCLAIMER } from "@/lib/portal/model";

export const metadata = { title: "Datenschutz und Hilfe" };

/** Plain-language transparency page. It does not replace a legally reviewed Datenschutzerklärung. */
export default function Page() {
  return (
    <>
      <PageHeader title="Datenschutz und Hilfe" intro="Was passiert mit Ihren Angaben, und wer ist wofür verantwortlich?" />
      <Notice tone="warn">Entwurf: Datenschutzerklärung, Impressum, Nutzungsbedingungen und die Information zur Barrierefreiheit sind noch nicht rechtlich geprüft und freigegeben.</Notice>
      <Card title="Wer wir sind" id="wer"><p>{DISCLAIMER}</p><p>Wir geben keine Rechtsberatung und treffen keine Entscheidungen über Leistungen. Verbindliche Bescheide erhalten Sie nur von der zuständigen Stelle.</p></Card>
      <Card title="Ihre Verantwortung" id="verantwortung"><p>Sie prüfen Ihre Angaben, bevor Sie sie senden. Sie überwachen Ihre gesetzlichen Fristen selbst. Behörden erreichen Sie nicht über dieses Portal.</p></Card>
      <Card title="Ihre Daten" id="daten">
        <p>Gespeichert werden Ihr Konto, Vorgänge, Anfragen, Verlauf, Nachrichten, Fristen, Termine und Dokumente. Dokumente werden verschlüsselt gespeichert.</p>
        <p>Entwürfe sieht CollaBrains in der Bearbeitungsansicht nicht. Personen mit technischem Zugriff auf den Server unterliegen davon abweichend den internen Zugriffsregeln.</p>
        <p>Braini arbeitet mit festen Regeln auf Ihren gespeicherten Daten. Ihre Fragen werden nicht gespeichert und nicht an einen externen KI-Anbieter gesendet.</p>
        <p>Auskunft und Löschung: Unter <Link href="/profiel">Mein Konto</Link> können Sie Ihre Daten exportieren oder Ihr Konto löschen. Dabei werden auch die Portaldaten gelöscht.</p>
      </Card>
      <Card title="Barrierefreiheit" id="barrierefreiheit">
        <p>Ziel ist die Konformität mit WCAG 2.2, Stufe AA. Geprüft wurde bisher automatisiert (axe) und in Teilen die Tastaturbedienung.</p>
        <p>Noch nicht geprüft: Bildschirmleseprogramme, starke Vergrößerung und Tests mit Menschen mit Behinderungen. Eine vollständige Konformität wird deshalb noch nicht zugesichert.</p>
        <p>Wenn Sie auf eine Barriere stoßen, schreiben Sie uns bitte im <Link href="/portal/postfach">Postfach</Link>.</p>
      </Card>
      <Card title="Hilfe" id="hilfe"><p>Schreiben Sie uns im <Link href="/portal/postfach">Postfach</Link> oder fordern Sie einen <Link href="/portal/anfragen/neu?type=gespraech">Rückruf</Link> an. Bei drohendem Fristablauf wenden Sie sich sofort an die zuständige Stelle oder eine Rechtsberatung.</p></Card>
    </>
  );
}
