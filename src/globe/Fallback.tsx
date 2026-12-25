import { useEffect, useRef } from 'react';
import { sampleLand, latLonToVec3 } from './continents';
import { DEFAULT_PARAMS, PRODUCTS, LINKS, cityById, paletteById, PRODUCT_GROUP_MAP } from '../data/world';
import type { PaletteId, ProductGroup } from '../data/world';

// The CPU path uses the same coastline mask, cities, camera pose and lifted routes as GlobeEngine.
// A single reusable static layer keeps atmospheric gradients out of the animation loop.
export default function GlobeFallback({
  palette = 'nebula',
  reduced = false,
  filter = 'all',
}: {
  palette?: PaletteId;
  reduced?: boolean;
  filter?: ProductGroup;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const longitude = useRef(-Math.PI / 2 - 0.34);
  const elapsed = useRef(0);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const land = sampleLand();
    const pal = paletteById(palette);
    const cities = cityById();
    const visible = (id: string) =>
      !PRODUCT_GROUP_MAP[id] || filter === 'all' || PRODUCT_GROUP_MAP[id] === filter;
    const links = LINKS.flatMap(([aid, bid]) => {
      const a = cities[aid],
        b = cities[bid];
      if (!a || !b || !visible(aid) || !visible(bid)) return [];
      const A = latLonToVec3(a.lat, a.lon),
        B = latLonToVec3(b.lat, b.lon);
      const angle = Math.acos(
        Math.min(
          1,
          Math.max(
            -1,
            A.reduce((sum, v, i) => sum + v * B[i], 0),
          ),
        ),
      );
      const arc = Array.from({ length: 41 }, (_, i) => {
        const t = i / 40;
        const v = A.map((x, j) => x * (1 - t) + B[j] * t);
        const lift = (1.01 + Math.sin(t * Math.PI) * (0.115 + (0.37 * angle) / Math.PI)) / Math.hypot(...v);
        return [v[0] * lift, v[1] * lift, v[2] * lift] as const;
      });
      return [arc];
    });
    const layer = document.createElement('canvas');
    const bg = layer.getContext('2d')!;
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.35), 1.8);
    let width = 0,
      height = 0,
      radius = 0;
    let colors: CanvasGradient;
    let raf = 0,
      last = 0;
    let dragX: number | null = null;
    const ct = Math.cos(0.48),
      st = Math.sin(0.48);
    const cr = Math.cos(-0.1),
      sr = Math.sin(-0.1);
    const perspective = 0.94 / DEFAULT_PARAMS.distance;
    const correction = Math.sqrt(1 - perspective ** 2);

    function render() {
      if (!ctx) return;
      const t = elapsed.current,
        r = radius;
      const c = Math.cos(longitude.current),
        s = Math.sin(longitude.current);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(layer, 0, 0, width, height);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      const project = (x: number, y: number, z: number) => {
        const a = x * c + z * s,
          b = -x * s + z * c;
        const d = y * ct - b * st,
          depth = y * st + b * ct;
        const k = (r * correction) / (1 - depth * perspective);
        return { x: (a * cr - d * sr) * k, y: -(a * sr + d * cr) * k, z: depth };
      };
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = colors;
      for (let i = 0; i < land.count; i++) {
        const p = project(land.points[i * 3], land.points[i * 3 + 1], land.points[i * 3 + 2]);
        if (p.z < perspective) continue;
        const twinkle = 0.81 + 0.19 * Math.sin(t * 1.45 + land.phases[i] * 42);
        const size = Math.max(0.8, r * 0.0077) * twinkle;
        ctx.globalAlpha = (0.46 + land.phases[i] * 0.41) * twinkle;
        ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
      const orb = (x: number, y: number, size: number, color: string) => {
        const light = ctx.createRadialGradient(x, y, 0, x, y, size);
        light.addColorStop(0, '#fff');
        light.addColorStop(0.22, color);
        light.addColorStop(1, color + '00');
        ctx.fillStyle = light;
        ctx.fillRect(x - size, y - size, size * 2, size * 2);
      };
      for (let i = 0; i < links.length; i++) {
        const route = links[i];
        const head = Math.floor(((t * 0.11 + i * 0.37 + 0.13) % 1) * route.length);
        let started = false;
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = [pal.a, pal.b, pal.c][i % 3] + '80';
        ctx.beginPath();
        for (let j = 0; j < route.length; j++) {
          const p = project(...route[j]);
          if (p.z < perspective && p.x * p.x + p.y * p.y < r * r) {
            started = false;
            continue;
          }
          if (started) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
          started = true;
          if (j === head) orb(p.x, p.y, 2.6, pal.a);
        }
        ctx.stroke();
      }
      PRODUCTS.forEach((node, i) => {
        if (!visible(node.id)) return;
        const p = project(...latLonToVec3(node.lat, node.lon, 1.025));
        if (p.z < perspective) return;
        const pulse = 1 + 0.17 * Math.sin(2 * t + i);
        orb(p.x, p.y, 10 * pulse, node.color);
        ctx.strokeStyle = node.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }
    const resize = () => {
      width = cv.parentElement!.clientWidth;
      height = cv.parentElement!.clientHeight;
      if (!width || !height) return;
      cv.width = layer.width = width * dpr;
      cv.height = layer.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r = (radius = Math.min(width, height) * 0.357);
      bg.setTransform(dpr, 0, 0, dpr, cv.width / 2, cv.height / 2);
      const halo = bg.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.35);
      halo.addColorStop(0, '#36159600');
      halo.addColorStop(0.42, '#674bffc9');
      halo.addColorStop(0.55, '#623dff40');
      halo.addColorStop(1, '#321da100');
      bg.fillStyle = halo;
      bg.fillRect(-width / 2, -height / 2, width, height);
      for (let i = 0; i < 3; i++) {
        bg.strokeStyle = [pal.a, pal.b, pal.c][i] + '52';
        bg.lineWidth = 0.8;
        bg.beginPath();
        bg.ellipse(0, 0, r * 1.42, r * 0.53, 0.25 - i * 0.56, 0, Math.PI * 2);
        bg.stroke();
      }
      const sea = bg.createRadialGradient(0, 0, 0, 0, 0, r);
      sea.addColorStop(0, '#101029');
      sea.addColorStop(0.66, '#111137');
      sea.addColorStop(0.87, '#1c174c');
      sea.addColorStop(0.96, '#302075');
      sea.addColorStop(0.991, '#532fbd');
      sea.addColorStop(1, '#a18cfc');
      bg.fillStyle = sea;
      bg.beginPath();
      bg.arc(0, 0, r, 0, 2 * Math.PI);
      bg.fill();
      bg.save();
      bg.clip();
      const edge = bg.createLinearGradient(-r, 0, r, 0);
      edge.addColorStop(0, '#e17fff96');
      edge.addColorStop(0.16, '#9b1bfa08');
      edge.addColorStop(0.6, '#1236fc00');
      edge.addColorStop(0.96, '#0e5aff77');
      edge.addColorStop(1, '#76dcffd9');
      bg.fillStyle = edge;
      bg.fillRect(-r, -r, 2 * r, 2 * r);
      bg.restore();
      colors = ctx.createLinearGradient(-r, 0, r, 0);
      colors.addColorStop(0, '#ffaeff');
      colors.addColorStop(0.35, '#df8bff');
      colors.addColorStop(0.71, '#ae9bff');
      colors.addColorStop(1, '#55caff');
      render();
    };
    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      if (time - last < 40 || !width || !height) return;
      const dt = Math.min(0.08, (time - last) / 1000);
      last = time;
      elapsed.current += dt;
      if (dragX === null) longitude.current += dt * DEFAULT_PARAMS.speed * 0.115;
      render();
    };
    const down = (event: PointerEvent) => {
      cv.setPointerCapture(event.pointerId);
      dragX = event.clientX;
    };
    const move = (event: PointerEvent) => {
      if (dragX === null) return;
      longitude.current += (event.clientX - dragX) * 0.0052;
      dragX = event.clientX;
    };
    const up = () => {
      dragX = null;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(cv.parentElement!);
    if (!reduced) {
      raf = requestAnimationFrame(frame);
      cv.addEventListener('pointerdown', down);
      cv.addEventListener('pointermove', move);
      cv.addEventListener('lostpointercapture', up);
    }
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('lostpointercapture', up);
      layer.width = layer.height = 1;
    };
  }, [palette, reduced, filter]);

  return (
    <canvas
      ref={ref}
      className="block h-full w-full"
      style={{ touchAction: 'pan-y', cursor: reduced ? 'auto' : 'grab' }}
      aria-hidden="true"
    />
  );
}
