"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { GlobeEngine } from "@/globe/Engine";
import { DEFAULT_PARAMS } from "@/data/world";
import GlobeFallback from "@/globe/Fallback";
import { useI18n } from "@/i18n/provider";
import "./globe.css";

function PostalOrbit() {
  return (
    <svg className="postal-orbit" viewBox="0 0 700 700" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="po-trail" x1="48" x2="589" y1="393" y2="233" gradientUnits="userSpaceOnUse">
          <stop stopColor="#cfaaff" stopOpacity="0" />
          <stop offset=".18" stopColor="#dcb8ff" stopOpacity=".56" />
          <stop offset=".68" stopColor="#e5e4ff" stopOpacity=".94" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
        <linearGradient id="po-wing" x1="48" x2="85" y1="15" y2="79" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset=".58" stopColor="#e2d8ff" />
          <stop offset="1" stopColor="#987bff" />
        </linearGradient>
        <linearGradient id="po-far" x1="54" x2="68" y1="11" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#b8a4ff" />
        </linearGradient>
        <linearGradient id="po-inner" x1="52" x2="76" y1="68" y2="9" gradientUnits="userSpaceOnUse">
          <stop stopColor="#633bee" />
          <stop offset=".54" stopColor="#9974ff" />
          <stop offset="1" stopColor="#dfd6ff" />
        </linearGradient>
      </defs>
      <path
        className="postal-trail"
        d="M100 364 C-21 487 35 566 236 485 C376 429 504 323 586 211"
        stroke="url(#po-trail)"
        strokeLinecap="round"
        strokeDasharray="4.6 7.6"
        strokeWidth="1.9"
      />
      <g transform="translate(550,146) rotate(-8 55 40)">
        <g className="postal-plane">
          <path d="M36 44L109 3L47 78L36 44Z" fill="url(#po-inner)" />
          <path d="M47 78L56 48L75 58L47 78Z" fill="#4423ab" />
          <path d="M2 26Q0 25 4 24L109 3 36 44Z" fill="url(#po-far)" />
          <path d="M47 78L49 50L109 3Z" fill="#8464fb" />
          <path d="M49 50L109 3 86 80Q86 82 84 80Z" fill="url(#po-wing)" />
          <path
            d="M2 25L109 3 49 50 85 80"
            stroke="#fff"
            strokeOpacity=".85"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M109 3L36 44L47 78" stroke="#d9caff" strokeWidth="1" strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}

/**
 * Exact 3D cinematic globe engine merged from the CollaBrains globe package.
 * Uses the engine's built-in procedural continent polygons (zero missing assets)
 * and automatically degrades to the matching 2D canvas renderer when WebGL is unavailable.
 */
export function CinematicGlobe({
  variant = "landing",
  showOrbit = variant === "landing",
}: {
  variant?: "landing" | "auth";
  showOrbit?: boolean;
}) {
  const { t } = useI18n();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const update = useRef<() => void>(() => {});
  const stopped = useRef(false);
  const [paused, setPaused] = useState(false);
  const [renderer, setRenderer] = useState<"loading" | "webgl" | "canvas">("loading");
  const [posterFailed, setPosterFailed] = useState(false);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!cv || !el) return;
    let engine: GlobeEngine | undefined;
    let disposed = false;
    let starting = false;
    let fallback = false;
    let shown = true;
    let raf = 0;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");

    function activateFallback() {
      if (disposed) return;
      fallback = true;
      engine?.dispose();
      engine = undefined;
      setRenderer("canvas");
    }

    async function start() {
      if (starting || engine || fallback || disposed || !shown) return;
      starting = true;
      try {
        const { GlobeEngine: Engine } = await import("@/globe/Engine");
        if (disposed || !cv) return;
        if (!Engine.isSupported()) {
          activateFallback();
          return;
        }
        const instance = new Engine(cv, {
          onContextLost: activateFallback,
          onMarkerClick: (i) => engine?.focusProduct(i),
          onReady: () => {
            requestAnimationFrame(() => {
              if (!disposed && !fallback) setRenderer("webgl");
            });
          },
        });
        engine = instance;
        instance.setLayout("framed");
        instance.setConcept("C");
        instance.setParams(DEFAULT_PARAMS);
        update.current();
      } catch {
        activateFallback();
      } finally {
        starting = false;
      }
    }

    function sync() {
      raf = 0;
      if (disposed || !el) return;
      const rect = el.getBoundingClientRect();
      const visible = rect.bottom > 0 && rect.top < window.innerHeight;
      if (shown !== visible) {
        shown = visible;
        setInView(visible);
      }
      if (!engine) {
        void start();
        return;
      }
      const progress =
        variant === "landing" && rect.height > 0
          ? Math.min(1, Math.max(0, -rect.top / rect.height))
          : 0;
      engine.setScroll(progress * 0.39, progress * 0.12, shown && !stopped.current ? 1 : 0);
    }

    update.current = sync;
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };
    const motion = () => {
      stopped.current = preference.matches;
      setPaused(stopped.current);
      sync();
    };
    motion();
    preference.addEventListener("change", motion);
    const resize = new ResizeObserver(() => {
      engine?.resize();
      onScroll();
    });
    resize.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      preference.removeEventListener("change", motion);
      window.removeEventListener("scroll", onScroll);
      engine?.dispose();
      update.current = () => {};
    };
  }, [variant]);

  const label = paused ? t("globe.play") : t("globe.pause");

  return (
    <div
      className={`cinematic-globe cinematic-globe--${variant}`}
      data-still={paused || !inView}
      data-renderer={renderer}
    >
      <div
        className="globe-viewport"
        ref={wrap}
        role="img"
        aria-label={t("globe.ariaLabel")}
      >
        <canvas className="globe-live" ref={canvas} aria-hidden="true" />
        {(renderer === "canvas" || renderer === "loading") && (
          <div className="globe-2d" aria-hidden="true">
            {variant === "landing" && !posterFailed ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src="/brand/globe.webp"
                alt=""
                width={1024}
                height={1024}
                decoding="async"
                fetchPriority="high"
                className="globe-poster"
                onError={() => setPosterFailed(true)}
              />
            ) : (
              <GlobeFallback palette="nebula" reduced={paused || !inView} />
            )}
          </div>
        )}
      </div>
      {showOrbit && <PostalOrbit />}
      <button
        type="button"
        className="globe-motion"
        title={label}
        aria-label={label}
        onClick={() => {
          stopped.current = !paused;
          setPaused(stopped.current);
          update.current();
        }}
      >
        {paused ? (
          <Play size={13} fill="currentColor" aria-hidden="true" />
        ) : (
          <Pause size={13} fill="currentColor" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
