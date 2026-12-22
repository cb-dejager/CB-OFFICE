"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ContactRound,
  FilePenLine,
  MailPlus,
  Mailbox,
  Menu,
  PackageCheck,
  Upload,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useI18n } from "@/i18n/provider";

type Point = { x: number; y: number };
type QuickAction = { href: string; label: string; icon: LucideIcon };
type DragGesture = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  timer: number | null;
  longPressed: boolean;
  cancelled: boolean;
};

const POSITION_KEY = "postai.mobile-navigation-position.v1";
const BUTTON_SIZE = 56;
const DRAG_HOLD_MS = 360;
const EDGE_GAP = 12;

function clampPosition(point: Point): Point {
  const rootStyle = getComputedStyle(document.documentElement);
  const safeTop = Number.parseFloat(rootStyle.getPropertyValue("--safe-area-top")) || 0;
  const safeBottom = Number.parseFloat(rootStyle.getPropertyValue("--safe-area-bottom")) || 0;
  const minX = EDGE_GAP;
  const maxX = Math.max(minX, window.innerWidth - BUTTON_SIZE - EDGE_GAP);
  const minY = EDGE_GAP + safeTop;
  const maxY = Math.max(minY, window.innerHeight - BUTTON_SIZE - EDGE_GAP - safeBottom);
  return {
    x: Math.min(maxX, Math.max(minX, point.x)),
    y: Math.min(maxY, Math.max(minY, point.y)),
  };
}

function isRoute(pathname: string, target: string) {
  return pathname === target || pathname.startsWith(`${target}/`);
}

/** A compact, draggable mobile quick-navigation control. */
export function BottomDock({ signedIn, dark = false }: { signedIn: boolean; dark?: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Point | null>(null);
  const [menuPosition, setMenuPosition] = useState<Point | null>(null);
  const [dragging, setDragging] = useState(false);
  const widgetRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const positionRef = useRef<Point | null>(null);
  const pendingPositionRef = useRef<Point | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const gestureRef = useRef<DragGesture | null>(null);
  const pointerListenersRef = useRef<{
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
    cancel: (event: PointerEvent) => void;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const account = (href: string) => signedIn ? href : `/login?next=${encodeURIComponent(href)}`;
  const isCurrent = (href: string) => {
    if (href.startsWith("/login?")) return false;
    return isRoute(pathname, href.split("?")[0]);
  };
  const closeMenu = useCallback(() => {
    setOpen(false);
    setMenuPosition(null);
  }, []);

  let actions: QuickAction[];
  if (pathname === "/start") {
    actions = [
      { href: account("/generator?mode=letter&intent=write"), label: t("nav.generator"), icon: FilePenLine },
      { href: signedIn ? "/brief-upload" : "/bestellen", label: t("start.upload"), icon: Upload },
      { href: account("/mijn-post"), label: t("nav.myPost"), icon: Mailbox },
    ];
  } else if (isRoute(pathname, "/bestellingen")) {
    actions = [
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
      { href: "/agenda", label: t("agenda.title"), icon: CalendarDays },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
    ];
  } else if (isRoute(pathname, "/agenda")) {
    actions = [
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
      { href: "/bestellingen", label: t("nav.orders"), icon: PackageCheck },
      { href: "/start", label: t("nav.send"), icon: MailPlus },
    ];
  } else if (isRoute(pathname, "/brieven")) {
    actions = [
      { href: "/generator?mode=letter&intent=write", label: t("nav.generator"), icon: FilePenLine },
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
      { href: "/bestellingen", label: t("nav.orders"), icon: PackageCheck },
    ];
  } else if (isRoute(pathname, "/mijn-post") || isRoute(pathname, "/dashboard")) {
    actions = [
      { href: "/bestellingen", label: t("nav.orders"), icon: PackageCheck },
      { href: "/generator?mode=letter&intent=write", label: t("nav.generator"), icon: FilePenLine },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
    ];
  } else if (isRoute(pathname, "/profiel")) {
    actions = [
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
      { href: "/contacten", label: t("nav.contacts"), icon: ContactRound },
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
    ];
  } else if (isRoute(pathname, "/contacten")) {
    actions = [
      { href: "/profiel", label: t("nav.profile"), icon: UserRound },
      { href: "/clienten", label: t("nav.clients"), icon: ContactRound },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
    ];
  } else if (isRoute(pathname, "/clienten")) {
    actions = [
      { href: "/profiel", label: t("nav.profile"), icon: UserRound },
      { href: "/contacten", label: t("nav.contacts"), icon: ContactRound },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
    ];
  } else if (isRoute(pathname, "/admin")) {
    actions = [
      { href: "/bestellingen", label: t("nav.orders"), icon: PackageCheck },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
      { href: "/start", label: t("nav.send"), icon: MailPlus },
    ];
  } else if (isRoute(pathname, "/probleem-melden")) {
    actions = [
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
      { href: "/start", label: t("nav.send"), icon: MailPlus },
    ];
  } else if (isRoute(pathname, "/dossier")) {
    actions = [
      { href: "/profiel", label: t("nav.profile"), icon: UserRound },
      { href: "/contacten", label: t("nav.contacts"), icon: ContactRound },
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
    ];
  } else {
    actions = [
      { href: "/start", label: t("nav.send"), icon: MailPlus },
      { href: "/mijn-post", label: t("nav.myPost"), icon: Mailbox },
      { href: "/dossier", label: t("nav.account"), icon: UserRound },
    ];
  }

  function commitPosition(next: Point) {
    const bounded = clampPosition(next);
    positionRef.current = bounded;
    pendingPositionRef.current = bounded;
    if (animationFrameRef.current !== null) return;
    animationFrameRef.current = window.requestAnimationFrame(() => {
      animationFrameRef.current = null;
      const latest = pendingPositionRef.current;
      if (latest) setPosition(latest);
    });
  }

  function persistPosition(next: Point) {
    try {
      window.localStorage.setItem(POSITION_KEY, JSON.stringify(next));
    } catch {
      // Dragging still works when storage is disabled; it just won't persist.
    }
  }

  function clearHoldTimer(gesture: DragGesture) {
    if (gesture.timer !== null) {
      window.clearTimeout(gesture.timer);
      gesture.timer = null;
    }
  }

  function removePointerListeners() {
    const listeners = pointerListenersRef.current;
    if (!listeners) return;
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.cancel);
    pointerListenersRef.current = null;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    removePointerListeners();
    const rect = event.currentTarget.getBoundingClientRect();
    const gesture: DragGesture = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      timer: null,
      longPressed: false,
      cancelled: false,
    };
    gestureRef.current = gesture;
    const listeners = { move: onPointerMove, up: onPointerUp, cancel: onPointerCancel };
    pointerListenersRef.current = listeners;
    window.addEventListener("pointermove", listeners.move);
    window.addEventListener("pointerup", listeners.up);
    window.addEventListener("pointercancel", listeners.cancel);
    gesture.timer = window.setTimeout(() => {
      if (gestureRef.current !== gesture) return;
      gesture.longPressed = true;
      closeMenu();
      setDragging(true);
      commitPosition({ x: gesture.originX, y: gesture.originY });
    }, DRAG_HOLD_MS);
  }

  function onPointerMove(event: PointerEvent) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (!gesture.longPressed) {
      if (distance > 8) {
        clearHoldTimer(gesture);
        gesture.cancelled = true;
      }
      return;
    }
    commitPosition({
      x: gesture.originX + event.clientX - gesture.startX,
      y: gesture.originY + event.clientY - gesture.startY,
    });
  }

  function onPointerUp(event: PointerEvent) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    clearHoldTimer(gesture);
    if (gesture.longPressed) {
      setDragging(false);
      const finalPosition = positionRef.current ?? { x: gesture.originX, y: gesture.originY };
      positionRef.current = finalPosition;
      setPosition(finalPosition);
      persistPosition(finalPosition);
    }
    if (gesture.longPressed || gesture.cancelled) {
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
    gestureRef.current = null;
    removePointerListeners();
  }

  function onPointerCancel(event: PointerEvent) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    clearHoldTimer(gesture);
    if (gesture.longPressed) {
      setDragging(false);
      const finalPosition = positionRef.current ?? { x: gesture.originX, y: gesture.originY };
      setPosition(finalPosition);
      persistPosition(finalPosition);
    }
    gestureRef.current = null;
    suppressClickRef.current = false;
    removePointerListeners();
  }

  function onTriggerClick() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (open) closeMenu();
    else setOpen(true);
  }

  useEffect(() => {
    let frame: number | null = null;
    try {
      const saved = window.localStorage.getItem(POSITION_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          const value = parsed as Partial<Point>;
          if (typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y)) {
            frame = window.requestAnimationFrame(() => {
              const bounded = clampPosition({ x: value.x!, y: value.y! });
              positionRef.current = bounded;
              setPosition(bounded);
            });
          }
        }
      }
    } catch {
      // Ignore invalid or unavailable browser storage.
    }
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    function keepOnScreen() {
      const current = positionRef.current;
      if (!current) return;
      const bounded = clampPosition(current);
      positionRef.current = bounded;
      setPosition(bounded);
      persistPosition(bounded);
    }
    window.addEventListener("resize", keepOnScreen);
    window.visualViewport?.addEventListener("resize", keepOnScreen);
    return () => {
      window.removeEventListener("resize", keepOnScreen);
      window.visualViewport?.removeEventListener("resize", keepOnScreen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function placeMenu() {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const panel = menuRef.current;
      if (!trigger || !panel) return;
      const panelWidth = panel.offsetWidth;
      const panelHeight = panel.offsetHeight;
      const min = EDGE_GAP;
      const maxLeft = Math.max(min, window.innerWidth - panelWidth - EDGE_GAP);
      const left = Math.min(maxLeft, Math.max(min, trigger.left + trigger.width / 2 - panelWidth / 2));
      const above = trigger.top - panelHeight - EDGE_GAP;
      const below = trigger.bottom + EDGE_GAP;
      const maxTop = Math.max(min, window.innerHeight - panelHeight - EDGE_GAP);
      const preferredTop = above >= min ? above : below;
      const top = Math.min(maxTop, Math.max(min, preferredTop));
      setMenuPosition({ x: left, y: top });
    }
    placeMenu();
    window.addEventListener("resize", placeMenu);
    window.visualViewport?.addEventListener("resize", placeMenu);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.visualViewport?.removeEventListener("resize", placeMenu);
    };
  }, [open, pathname, position, signedIn]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      closeMenu();
      triggerRef.current?.focus();
    }
    function onOutsidePointer(event: PointerEvent) {
      if (!widgetRef.current?.contains(event.target as Node)) closeMenu();
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onOutsidePointer);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onOutsidePointer);
    };
  }, [open, closeMenu]);

  useEffect(() => () => {
    const gesture = gestureRef.current;
    if (gesture) clearHoldTimer(gesture);
    removePointerListeners();
    if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
  }, []);

  return (
    <div
      ref={widgetRef}
      className={`postai-float ${dark ? "postai-float-dark" : ""} ${dragging ? "is-dragging" : ""}`}
      style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={t(open ? "nav.closeMenu" : "nav.openQuickActions")}
        aria-describedby={`${menuId}-drag-hint`}
        aria-expanded={open}
        aria-controls={menuId}
        title={t("nav.moveHint")}
        className="postai-float-trigger"
        onPointerDown={onPointerDown}
        onClick={onTriggerClick}
      >
        {open ? <X size={21} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
      </button>
      <span id={`${menuId}-drag-hint`} className="sr-only">{t("nav.moveHint")}</span>
      <nav
        ref={menuRef}
        id={menuId}
        aria-label={t("nav.quickActions")}
        aria-hidden={!open}
        inert={!open}
        className={`postai-float-menu ${open ? "is-open" : ""}`}
        style={{
          left: menuPosition?.x ?? 0,
          top: menuPosition?.y ?? 0,
          visibility: menuPosition ? undefined : "hidden",
        }}
      >
        <p className="postai-float-menu-title">{t("nav.quickActions")}</p>
        <div className="postai-float-menu-links">
          {actions.map(({ href, label, icon: Icon }) => (
            <Link
              key={`${href}-${label}`}
              href={href}
              aria-current={isCurrent(href) ? "page" : undefined}
              className={`postai-float-link ${isCurrent(href) ? "is-current" : ""}`}
              onClick={closeMenu}
            >
              <span className="postai-float-link-icon"><Icon size={18} aria-hidden="true" /></span>
              <span className="postai-float-link-label">{label}</span>
            </Link>
          ))}
        </div>
        <p className="postai-float-menu-hint">{t("nav.moveHint")}</p>
      </nav>
    </div>
  );
}
