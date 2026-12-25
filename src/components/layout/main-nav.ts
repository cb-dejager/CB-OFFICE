import { House, Mailbox, PackageCheck, UserRound, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@/i18n/messages";

export type MainNavItem = { href: string; labelKey: MessageKey; icon: LucideIcon; routes: readonly string[] };

/**
 * The one definition of the signed-in main menu. The sidebar, the start page and
 * the mobile tab bar all use it, so a page is always found in the same place.
 */
export const mainNav: readonly MainNavItem[] = [
  { href: "/start", labelKey: "nav.send", icon: House, routes: ["/start", "/generator", "/sjablonen"] },
  { href: "/mijn-post", labelKey: "nav.myPost", icon: Mailbox, routes: ["/mijn-post", "/brieven", "/brief-upload", "/agenda", "/checkout"] },
  { href: "/bestellingen", labelKey: "nav.orders", icon: PackageCheck, routes: ["/bestellingen"] },
  { href: "/dossier", labelKey: "nav.account", icon: UserRound, routes: ["/dossier", "/profiel", "/clienten", "/contacten", "/probleem-melden", "/voertuigen"] },
];

export function isRouteActive(pathname: string, routes: readonly string[]): boolean {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
