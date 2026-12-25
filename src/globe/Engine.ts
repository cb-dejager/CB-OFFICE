import * as THREE from "three";
import {
  DEFAULT_PARAMS, PRODUCTS, MINOR_CITIES, LINKS, cityById, paletteById, PRODUCT_GROUP_MAP,
} from "../data/world";
import type { ConceptId, GlobeParams, ProductGroup } from "../data/world";
import { sampleLand, buildLandMask, latLonToVec3 } from "./continents";
import {
  surfaceVert, surfaceFrag, dotsVert, dotsFrag, arcsVert, arcsFrag,
  nodesVert, nodesFrag, atmoVert, atmoFrag, starsVert, starsFrag,
} from "./shaders";

export interface EngineStats {
  fps: number; ms: number; calls: number; points: number; dpr: number;
}
export interface LabelInfo { x: number; y: number; o: number; s: number; }
export interface BenchResult { fps: number; ms: number; worst: number; }
export interface CaptureOpts {
  width: number; height: number; concept?: ConceptId;
  heroPose?: boolean; format?: "image/png" | "image/jpeg";
}
export interface EngineEvents {
  onStats?: (s: EngineStats) => void;
  onReady?: () => void;
  onMarkerHover?: (i: number) => void;
  onMarkerClick?: (i: number) => void;
  onLabels?: (l: LabelInfo[]) => void;
  onCore?: (c: LabelInfo) => void;
  onContextLost?: () => void;
}

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const track = (stops: [number, number][]) => (p: number) => {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (p <= stops[i][0]) {
      const [p0, v0] = stops[i - 1];
      const [p1, v1] = stops[i];
      return lerp(v0, v1, ss(p0, p1, p));
    }
  }
  return stops[stops.length - 1][1];
};

const xDesktop = track([[0, 0.85], [0.28, -0.85], [0.55, 0.85], [0.8, -1.34], [1, -1.34]]);
const yDesktop = track([[0, -0.02], [1, 0.06]]);
const sDesktop = track([[0, 1], [0.7, 0.94], [1, 0.88]]);
const xMobile = track([[0, 0], [1, 0]]);
const yMobile = track([[0, 0.62], [0.3, 0.4], [0.68, 0.55], [1, 0.95]]);
const sMobile = track([[0, 0.8], [0.7, 0.72], [1, 0.52]]);

const CONCEPT_WEIGHTS: Record<ConceptId, { A: number; B: number; C: number }> = {
  A: { A: 1, B: 0, C: 0 },
  B: { A: 0, B: 1, C: 0 },
  C: { A: 0, B: 0, C: 1 },
};

function glowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, outer);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(cv);
}

export class GlobeEngine {
  static isSupported(): boolean {
    try {
      const cv = document.createElement("canvas");
      return !!(cv.getContext("webgl2") || cv.getContext("webgl"));
    } catch {
      return false;
    }
  }

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private canvas: HTMLCanvasElement;
  private events: EngineEvents;

  private root = new THREE.Group();
  private tilt = new THREE.Group();
  private spin = new THREE.Group();
  private cloud = new THREE.Group();

  private G: Record<string, THREE.IUniform> = {};
  private mats: Record<string, THREE.ShaderMaterial> = {};
  private objs: Record<string, THREE.Object3D> = {};
  private ringMats: THREE.LineBasicMaterial[] = [];
  private rings: THREE.Line[] = [];
  private glowSprite!: THREE.Sprite;
  private coreSprite!: THREE.Sprite;
  private orbitMat!: THREE.LineBasicMaterial;
  private landCount = 0;
  private shellCount = 0;

  params: GlobeParams = { ...DEFAULT_PARAMS };
  concept: ConceptId = "C";
  layout: "scene" | "framed" = "scene";
  reduced = false;

  private weights = { A: 0, B: 0, C: 1 };
  private scrollT = { cam: 0, eco: 0, fade: 1 };
  private scrollC = { cam: 0, eco: 0, fade: 1 };
  private pointer = { x: 0, y: 0 };
  private par = { x: 0, y: 0 };
  private spinAngle = (-8 * Math.PI) / 180 - Math.PI / 2;
  private spinVel = 0;
  private spinTarget: number | null = null;
  private autoResume = 0;
  private dragging = false;
  private dragMoved = 0;
  private lastPX = 0;
  private lastPT = 0;
  private hover = -1;
  highlight = -1;

  private clock = 0;
  private lastT = 0;
  private readyFired = false;
  private raf = 0;
  private active = true;
  private running = false;
  private disposed = false;
  private w = 1;
  private h = 1;
  private mobile = false;
  private dpr = 1;
  private dprCap = 2;
  private fpsEma = 60;
  private statTimer = 0;
  private adaptTimer = 0;
  private adaptCooldown = 0;

  private labels: LabelInfo[] = PRODUCTS.map(() => ({ x: 0, y: 0, o: 0, s: 1 }));
  private core: LabelInfo = { x: 0, y: 0, o: 0, s: 1 };
  private markerFront: boolean[] = PRODUCTS.map(() => true);
  private visibleProducts: boolean[] = PRODUCTS.map(() => true);
  private arcOwnerA: number[] = [];
  private arcOwnerB: number[] = [];
  private markerPos: THREE.Vector3[] = PRODUCTS.map(() => new THREE.Vector3());
  private bench: {
    phase: "settle" | "run"; until: number; start: number;
    frames: number; worst: number; resolve: (r: BenchResult) => void;
  } | null = null;
  private benchToken = 0;

  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpC = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, events: EngineEvents) {
    this.canvas = canvas;
    this.events = events;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: true, powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
    this.camera.position.set(0, 0.12, 3.4);
    this.dprCap = Math.min(Math.max(window.devicePixelRatio || 1, 1.32), 2);
    this.dpr = this.dprCap;

    this.scene.add(this.root);
    this.root.add(this.tilt);
    this.tilt.add(this.spin);
    this.tilt.add(this.cloud);

    this.build();
    this.resize();
    this.bind();
    this.applyPalette();
    this.start();
  }

  /* ------------------------------ build ----------------------------- */

  private build() {
    const G = this.G;
    G.uTime = { value: 0 };
    G.uPixelRatio = { value: this.dpr };
    G.uColA = { value: new THREE.Color("#8b5cf6") };
    G.uColB = { value: new THREE.Color("#22d3ee") };
    G.uColC = { value: new THREE.Color("#e935d8") };
    G.uAtmo = { value: new THREE.Color("#6d5cff") };
    G.uGlow = { value: 1 };
    G.uRevealSurf = { value: 0 };
    G.uRevealDots = { value: 0 };
    G.uRevealArcs = { value: 0 };
    G.uRevealNodes = { value: 0 };
    G.uPulseGate = { value: 0 };
    G.uRevealStars = { value: 0 };
    G.uPulseSpeed = { value: 1 };
    G.uPulses = { value: 1 };

    const U = (extra: Record<string, THREE.IUniform>) => ({ ...G, ...extra });

    /* Kern-bol */
    const maskTex = new THREE.CanvasTexture(buildLandMask());
    maskTex.wrapS = THREE.RepeatWrapping;
    const surfMat = new THREE.ShaderMaterial({
      vertexShader: surfaceVert, fragmentShader: surfaceFrag, transparent: true,
      uniforms: U({
        uMask: { value: maskTex },
        uSun: { value: new THREE.Vector3(-0.62, 0.38, 0.68) },
        uOpacity: { value: 0 }, uReveal: G.uRevealSurf,
      }),
    });
    const seg = window.innerWidth < 768 ? 64 : 96;
    const surf = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.floor(seg * 0.66)), surfMat);
    surf.renderOrder = 1;
    this.spin.add(surf);
    this.mats.surface = surfMat;
    this.objs.surface = surf;

    /* Land-dots */
    const land = sampleLand();
    this.landCount = land.count;
    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute("position", new THREE.BufferAttribute(land.points, 3));
    landGeo.setAttribute("aPhase", new THREE.BufferAttribute(land.phases, 1));
    const landMat = new THREE.ShaderMaterial({
      vertexShader: dotsVert, fragmentShader: dotsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uSize: { value: 0.045 }, uReveal: G.uRevealDots,
        uOpacity: { value: 0 }, uBackFade: { value: 0.06 },
      }),
    });
    const landPts = new THREE.Points(landGeo, landMat);
    landPts.scale.setScalar(1.004);
    landPts.renderOrder = 2;
    this.spin.add(landPts);
    this.mats.land = landMat;
    this.objs.land = landPts;

    /* Uniforme deeltjesschil (concept B) */
    const shellN = 5200;
    const sPos = new Float32Array(shellN * 3);
    const sPh = new Float32Array(shellN);
    const GA = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < shellN; i++) {
      const y = 1 - (2 * (i + 0.5)) / shellN;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      sPos[i * 3] = Math.cos(i * GA) * r * 1.015;
      sPos[i * 3 + 1] = y * 1.015;
      sPos[i * 3 + 2] = Math.sin(i * GA) * r * 1.015;
      sPh[i] = (i * 0.61803) % 1;
    }
    this.shellCount = shellN;
    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    shellGeo.setAttribute("aPhase", new THREE.BufferAttribute(sPh, 1));
    const shellMat = new THREE.ShaderMaterial({
      vertexShader: dotsVert, fragmentShader: dotsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uSize: { value: 0.034 }, uReveal: G.uRevealDots,
        uOpacity: { value: 0 }, uBackFade: { value: 0.22 },
      }),
    });
    const shellPts = new THREE.Points(shellGeo, shellMat);
    shellPts.renderOrder = 2;
    this.spin.add(shellPts);
    this.mats.shell = shellMat;
    this.objs.shell = shellPts;

    /* Zwevende deeltjeswolk */
    const cloudN = 620;
    const cPos = new Float32Array(cloudN * 3);
    const cPh = new Float32Array(cloudN);
    for (let i = 0; i < cloudN; i++) {
      const r = 1.35 + Math.pow(Math.random(), 1.6) * 1.5;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      cPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      cPos[i * 3 + 1] = r * Math.cos(ph) * 0.75;
      cPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      cPh[i] = Math.random();
    }
    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute("position", new THREE.BufferAttribute(cPos, 3));
    cloudGeo.setAttribute("aPhase", new THREE.BufferAttribute(cPh, 1));
    const cloudMat = new THREE.ShaderMaterial({
      vertexShader: dotsVert, fragmentShader: dotsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uSize: { value: 0.05 }, uReveal: G.uRevealDots,
        uOpacity: { value: 0 }, uBackFade: { value: 0.75 },
      }),
    });
    const cloudPts = new THREE.Points(cloudGeo, cloudMat);
    cloudPts.renderOrder = 2;
    this.cloud.add(cloudPts);
    this.mats.cloud = cloudMat;
    this.objs.cloud = cloudPts;

    /* Draadmodel */
    const wireGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.24, 1));
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x8b5cf6, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const wire = new THREE.LineSegments(wireGeo, wireMat);
    wire.renderOrder = 2;
    this.spin.add(wire);
    this.objs.wire = wire;
    this.ringMats.push(wireMat);

    /* Halo-ringen */
    const ringGeo = new THREE.BufferGeometry();
    const rn = 160;
    const rp = new Float32Array(rn * 3);
    for (let i = 0; i < rn; i++) {
      const a = (i / rn) * Math.PI * 2;
      rp[i * 3] = Math.cos(a);
      rp[i * 3 + 1] = Math.sin(a);
      rp[i * 3 + 2] = 0;
    }
    ringGeo.setAttribute("position", new THREE.BufferAttribute(rp, 3));
    const ringDefs = [
      { r: 1.5, color: 0x8b5cf6, rx: 1.25, ry: 0.4, sp: 0.05 },
      { r: 1.68, color: 0x22d3ee, rx: -1.05, ry: -0.55, sp: -0.04 },
      { r: 1.88, color: 0xe935d8, rx: 1.75, ry: 0.9, sp: 0.03 },
    ];
    ringDefs.forEach((d) => {
      const m = new THREE.LineBasicMaterial({
        color: d.color, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const ring = new THREE.LineLoop(ringGeo, m);
      ring.scale.setScalar(d.r);
      ring.rotation.set(d.rx, d.ry, 0);
      ring.renderOrder = 2;
      ring.userData.sp = d.sp;
      this.tilt.add(ring);
      this.rings.push(ring);
      this.ringMats.push(m);
    });

    /* Netwerkbogen */
    const cities = cityById();
    const colorOf = (id: string) => {
      const p = PRODUCTS.find((pp) => pp.id === id);
      return new THREE.Color(p ? p.color : "#7d7aff");
    };
    const SEG = 48;
    const aPos: number[] = [];
    const aT: number[] = [];
    const aSeed: number[] = [];
    const aCA: number[] = [];
    const aCB: number[] = [];
    const aOA: number[] = [];
    const aOB: number[] = [];
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vm = new THREE.Vector3();
    LINKS.forEach(([ia, ib], li) => {
      const A = cities[ia];
      const B = cities[ib];
      if (!A || !B) return;
      va.set(...latLonToVec3(A.lat, A.lon, 1.01));
      vb.set(...latLonToVec3(B.lat, B.lon, 1.01));
      const angle = va.angleTo(vb);
      const alt = 0.115 + 0.37 * (angle / Math.PI);
      const ca = colorOf(ia);
      const cb = colorOf(ib);
      const ownerA = PRODUCTS.findIndex((p) => p.id === ia);
      const ownerB = PRODUCTS.findIndex((p) => p.id === ib);
      const seed = (li * 0.37 + 0.13) % 1;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        vm.copy(va).lerp(vb, t).normalize()
          .multiplyScalar(1.01 + Math.sin(Math.PI * t) * alt);
        pts.push(vm.clone());
      }
      for (let s = 0; s < SEG; s++) {
        for (const k of [s, s + 1]) {
          aPos.push(pts[k].x, pts[k].y, pts[k].z);
          aT.push(k / SEG);
          aSeed.push(seed);
          aCA.push(ca.r, ca.g, ca.b);
          aCB.push(cb.r, cb.g, cb.b);
          aOA.push(ownerA);
          aOB.push(ownerB);
        }
      }
    });
    this.arcOwnerA = aOA;
    this.arcOwnerB = aOB;
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(aPos), 3));
    arcGeo.setAttribute("aT", new THREE.BufferAttribute(new Float32Array(aT), 1));
    arcGeo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(aSeed), 1));
    arcGeo.setAttribute("aColA", new THREE.BufferAttribute(new Float32Array(aCA), 3));
    arcGeo.setAttribute("aColB", new THREE.BufferAttribute(new Float32Array(aCB), 3));
    arcGeo.setAttribute("aVisible", new THREE.BufferAttribute(new Float32Array(aT.length).fill(1), 1));
    const arcMat = new THREE.ShaderMaterial({
      vertexShader: arcsVert, fragmentShader: arcsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({ uReveal: G.uRevealArcs, uOpacity: { value: 0 } }),
    });
    const arcs = new THREE.LineSegments(arcGeo, arcMat);
    arcs.renderOrder = 3;
    this.spin.add(arcs);
    this.mats.arcs = arcMat;
    this.objs.arcs = arcs;

    /* Kleine netwerkknooppunten */
    const minorGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(MINOR_CITIES.length * 3);
    const mCol = new Float32Array(MINOR_CITIES.length * 3);
    const mSize = new Float32Array(MINOR_CITIES.length);
    const mIdx = new Float32Array(MINOR_CITIES.length);
    MINOR_CITIES.forEach((c, i) => {
      const p = latLonToVec3(c.lat, c.lon, 1.015);
      mPos.set(p, i * 3);
      this.tmpC.set("#ada7ff");
      mCol.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], i * 3);
      mSize[i] = 0.26;
      mIdx[i] = i + 20;
    });
    minorGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    minorGeo.setAttribute("aColor", new THREE.BufferAttribute(mCol, 3));
    minorGeo.setAttribute("aSize", new THREE.BufferAttribute(mSize, 1));
    minorGeo.setAttribute("aIdx", new THREE.BufferAttribute(mIdx, 1));
    minorGeo.setAttribute("aVisible", new THREE.BufferAttribute(new Float32Array(MINOR_CITIES.length).fill(1), 1));
    const minorMat = new THREE.ShaderMaterial({
      vertexShader: nodesVert, fragmentShader: nodesFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uReveal: G.uRevealNodes, uOpacity: { value: 0 },
        uHighlight: { value: -1 }, uScale: { value: 1 },
      }),
    });
    const minorPts = new THREE.Points(minorGeo, minorMat);
    minorPts.renderOrder = 4;
    this.spin.add(minorPts);
    this.mats.minor = minorMat;
    this.objs.minor = minorPts;

    /* Productmarkers */
    const mkGeo = new THREE.BufferGeometry();
    const kPos = new Float32Array(PRODUCTS.length * 3);
    const kCol = new Float32Array(PRODUCTS.length * 3);
    const kSize = new Float32Array(PRODUCTS.length);
    const kIdx = new Float32Array(PRODUCTS.length);
    PRODUCTS.forEach((p, i) => {
      kPos.set(latLonToVec3(p.lat, p.lon, 1.03), i * 3);
      this.tmpC.set(p.color);
      kCol.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], i * 3);
      kSize[i] = 0.46;
      kIdx[i] = i;
    });
    mkGeo.setAttribute("position", new THREE.BufferAttribute(kPos, 3));
    mkGeo.setAttribute("aColor", new THREE.BufferAttribute(kCol, 3));
    mkGeo.setAttribute("aSize", new THREE.BufferAttribute(kSize, 1));
    mkGeo.setAttribute("aIdx", new THREE.BufferAttribute(kIdx, 1));
    mkGeo.setAttribute("aVisible", new THREE.BufferAttribute(new Float32Array(PRODUCTS.length).fill(1), 1));
    const mkMat = new THREE.ShaderMaterial({
      vertexShader: nodesVert, fragmentShader: nodesFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uReveal: G.uRevealNodes, uOpacity: { value: 0 },
        uHighlight: { value: -1 }, uScale: { value: 1 },
      }),
    });
    const markers = new THREE.Points(mkGeo, mkMat);
    markers.renderOrder = 5;
    markers.frustumCulled = false;
    this.tilt.add(markers);
    this.mats.markers = mkMat;
    this.objs.markers = markers;

    /* Spaken (ecosysteem-fase) */
    const SPK = 24;
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PRODUCTS.length * SPK * 2 * 3), 3));
    const spT = new Float32Array(PRODUCTS.length * SPK * 2);
    const spSeed = new Float32Array(PRODUCTS.length * SPK * 2);
    const spCA = new Float32Array(PRODUCTS.length * SPK * 2 * 3);
    const spCB = new Float32Array(PRODUCTS.length * SPK * 2 * 3);
    PRODUCTS.forEach((p, i) => {
      this.tmpC.set(p.color);
      for (let s = 0; s < SPK; s++) {
        for (const k of [s, s + 1]) {
          const j = i * SPK * 2 + s * 2 + (k === s ? 0 : 1);
          spT[j] = k / SPK;
          spSeed[j] = i * 0.13;
          spCA.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], j * 3);
          spCB.set([0.85, 0.9, 1.0], j * 3);
        }
      }
    });
    spGeo.setAttribute("aT", new THREE.BufferAttribute(spT, 1));
    spGeo.setAttribute("aSeed", new THREE.BufferAttribute(spSeed, 1));
    spGeo.setAttribute("aColA", new THREE.BufferAttribute(spCA, 3));
    spGeo.setAttribute("aColB", new THREE.BufferAttribute(spCB, 3));
    spGeo.setAttribute("aVisible", new THREE.BufferAttribute(new Float32Array(spT.length).fill(1), 1));
    const spMat = new THREE.ShaderMaterial({
      vertexShader: arcsVert, fragmentShader: arcsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({ uReveal: G.uRevealArcs, uOpacity: { value: 0 } }),
    });
    const spokes = new THREE.LineSegments(spGeo, spMat);
    spokes.renderOrder = 3;
    spokes.frustumCulled = false;
    this.tilt.add(spokes);
    this.mats.spokes = spMat;
    this.objs.spokes = spokes;

    /* Orbit-ring */
    this.orbitMat = new THREE.LineBasicMaterial({
      color: 0x8b5cf6, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const orbit = new THREE.LineLoop(ringGeo, this.orbitMat);
    orbit.scale.setScalar(2.05);
    orbit.rotation.x = Math.PI / 2;
    orbit.renderOrder = 2;
    this.tilt.add(orbit);
    this.objs.orbit = orbit;

    /* Atmosfeer */
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: atmoVert, fragmentShader: atmoFrag, transparent: true,
      side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({
        uColor: G.uAtmo, uColorB: G.uColB,
        uIntensity: { value: 1 }, uOpacity: { value: 1 },
      }),
    });
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.17, 48, 32), atmoMat);
    atmo.renderOrder = 6;
    this.root.add(atmo);
    this.mats.atmo = atmoMat;
    this.objs.atmo = atmo;

    /* Gloed-sprites */
    const glowMat = new THREE.SpriteMaterial({
      map: glowTexture("rgba(120,90,255,0.5)", "rgba(60,120,255,0.16)"),
      transparent: true, opacity: 0, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.glowSprite = new THREE.Sprite(glowMat);
    this.glowSprite.scale.setScalar(4.2);
    this.glowSprite.renderOrder = 0;
    this.root.add(this.glowSprite);

    const coreMat = new THREE.SpriteMaterial({
      map: glowTexture("rgba(190,170,255,0.9)", "rgba(120,90,255,0.3)"),
      transparent: true, opacity: 0, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.coreSprite = new THREE.Sprite(coreMat);
    this.coreSprite.scale.setScalar(1.5);
    this.coreSprite.renderOrder = 7;
    this.root.add(this.coreSprite);

    /* Sterren */
    const stN = 1500;
    const stPos = new Float32Array(stN * 3);
    const stSize = new Float32Array(stN);
    const stPh = new Float32Array(stN);
    for (let i = 0; i < stN; i++) {
      const r = 30 + Math.random() * 55;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      stPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      stPos[i * 3 + 1] = r * Math.cos(ph);
      stPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      stSize[i] = 0.14 + Math.pow(Math.random(), 2.4) * 0.42;
      stPh[i] = Math.random();
    }
    const stGeo = new THREE.BufferGeometry();
    stGeo.setAttribute("position", new THREE.BufferAttribute(stPos, 3));
    stGeo.setAttribute("aSize", new THREE.BufferAttribute(stSize, 1));
    stGeo.setAttribute("aPhase", new THREE.BufferAttribute(stPh, 1));
    const stMat = new THREE.ShaderMaterial({
      vertexShader: starsVert, fragmentShader: starsFrag, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: U({ uReveal: G.uRevealStars, uOpacity: { value: 1 } }),
    });
    const stars = new THREE.Points(stGeo, stMat);
    stars.renderOrder = -1;
    this.scene.add(stars);
    this.mats.stars = stMat;
    this.objs.stars = stars;
  }

  /* ---------------------------- interactie --------------------------- */

  private onPointerDown = (e: PointerEvent) => {
    this.dragging = true;
    this.dragMoved = 0;
    this.lastPX = e.clientX;
    this.lastPT = performance.now();
    this.spinTarget = null;
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.dragging) {
      const dx = e.clientX - this.lastPX;
      const now = performance.now();
      const dt = Math.max(8, now - this.lastPT) / 1000;
      this.spinAngle += dx * 0.0052;
      this.spinVel = (dx * 0.0052) / dt;
      this.dragMoved += Math.abs(dx) + Math.abs(e.movementY || 0);
      this.lastPX = e.clientX;
      this.lastPT = now;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.dragMoved < 7) {
      this.spinVel = 0;
      const i = this.pickMarker(e.clientX, e.clientY);
      if (i >= 0) this.events.onMarkerClick?.(i);
    }
    this.autoResume = this.clock + 4;
  };

  private onWindowMove = (e: PointerEvent) => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    if (!this.dragging && e.target === this.canvas) {
      const i = this.pickMarker(e.clientX, e.clientY);
      if (i !== this.hover) {
        this.hover = i;
        this.canvas.style.cursor = i >= 0 ? "pointer" : "grab";
        this.events.onMarkerHover?.(i);
      }
    }
  };

  private onVis = () => {
    if (document.hidden) this.stop();
    else if (this.active) this.start();
  };

  private onLost = (e: Event) => {
    e.preventDefault();
    this.stop();
    this.events.onContextLost?.();
  };

  private bind() {
    this.canvas.style.cursor = "grab";
    this.canvas.style.touchAction = "pan-y";
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    window.addEventListener("pointermove", this.onWindowMove, { passive: true });
    document.addEventListener("visibilitychange", this.onVis);
  }

  private pickMarker(cx: number, cy: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = cx - rect.left;
    const y = cy - rect.top;
    let best = -1;
    let bd = 30;
    if ((this.G.uRevealNodes.value as number) < 0.5) return -1;
    this.labels.forEach((l, i) => {
      if (!this.markerFront[i] || !this.visibleProducts[i]) return;
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /* ------------------------------ publiek ---------------------------- */

  setParams(p: GlobeParams) {
    const prevQ = this.params.quality;
    this.params = { ...p };
    this.applyPalette();
    this.G.uPulseSpeed.value = p.pulseSpeed;
    this.G.uPulses.value = p.pulses ? 1 : 0;
    this.G.uGlow.value = p.glow;
    (this.objs.land as THREE.Points).geometry.setDrawRange(0, Math.floor(this.landCount * p.density));
    (this.objs.shell as THREE.Points).geometry.setDrawRange(0, Math.floor(this.shellCount * (0.25 + 0.75 * p.particles)));
    if (p.quality !== prevQ) this.applyQuality();
  }

  private applyQuality() {
    const q = this.params.quality;
    const target = q === "low" ? 1 : q === "medium" ? Math.min(1.5, this.dprCap) : this.dprCap;
    this.dpr = target;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.G.uPixelRatio.value = this.dpr;
  }

  private applyPalette() {
    const pal = paletteById(this.params.palette);
    (this.G.uColA.value as THREE.Color).set(pal.a);
    (this.G.uColB.value as THREE.Color).set(pal.b);
    (this.G.uColC.value as THREE.Color).set(pal.c);
    (this.G.uAtmo.value as THREE.Color).set(pal.atmo);
    this.ringMats[0]?.color.set(pal.a);
    this.ringMats[1]?.color.set(pal.a);
    this.ringMats[2]?.color.set(pal.b);
    this.ringMats[3]?.color.set(pal.c);
    this.orbitMat.color.set(pal.a);
    this.glowSprite.material.color.set(pal.atmo).lerp(new THREE.Color("#ffffff"), 0.35);
    this.coreSprite.material.color.set(pal.a).lerp(new THREE.Color("#ffffff"), 0.5);
  }

  setConcept(id: ConceptId) {
    this.concept = id;
  }

  setLayout(layout: "scene" | "framed") {
    this.layout = layout;
    if (layout === "framed") {
      // The server-rendered cover shows this exact frame. Continue without a blank shader intro.
      this.clock = 4.4;
      this.spinAngle = -Math.PI / 2 - 0.34;
    }
  }

  setScroll(cam: number, eco: number, fade: number) {
    this.scrollT.cam = cam;
    this.scrollT.eco = eco;
    this.scrollT.fade = fade;
    const shouldRun = fade > 0.02;
    if (shouldRun !== this.active) {
      this.active = shouldRun;
      if (shouldRun && !document.hidden) this.start();
      else if (!shouldRun) this.stop();
    }
  }

  setReducedMotion(b: boolean) {
    this.reduced = b;
  }

  setHighlight(i: number) {
    this.highlight = i;
  }

  /** Nieuwe release: filter producten én hun routes live op de GPU-attributen. */
  setProductFilter(group: ProductGroup) {
    const mask = PRODUCTS.map((p) => group === "all" || PRODUCT_GROUP_MAP[p.id] === group);
    this.visibleProducts = mask;

    const markerVis = (this.objs.markers as THREE.Points).geometry.getAttribute("aVisible") as THREE.BufferAttribute;
    mask.forEach((visible, i) => markerVis.setX(i, visible ? 1 : 0));
    markerVis.needsUpdate = true;

    const arcVis = (this.objs.arcs as THREE.LineSegments).geometry.getAttribute("aVisible") as THREE.BufferAttribute;
    for (let i = 0; i < arcVis.count; i++) {
      const a = this.arcOwnerA[i] ?? -1;
      const b = this.arcOwnerB[i] ?? -1;
      const visible = (a < 0 || mask[a]) && (b < 0 || mask[b]);
      arcVis.setX(i, visible ? 1 : 0);
    }
    arcVis.needsUpdate = true;

    const spokeVis = (this.objs.spokes as THREE.LineSegments).geometry.getAttribute("aVisible") as THREE.BufferAttribute;
    for (let i = 0; i < spokeVis.count; i++) {
      spokeVis.setX(i, mask[Math.floor(i / 48)] ? 1 : 0);
    }
    spokeVis.needsUpdate = true;
  }

  focusProduct(i: number) {
    const p = PRODUCTS[i];
    if (!p) return;
    const [x, , z] = latLonToVec3(p.lat, p.lon, 1);
    const target = Math.atan2(-x, z);
    const cur = this.spinAngle;
    let diff = (target - cur) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.spinTarget = cur + diff;
    this.spinVel = 0;
    this.autoResume = this.clock + 7;
    this.highlight = i;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const nextW = Math.max(1, parent.clientWidth), nextH = Math.max(1, parent.clientHeight);
    if (this.w === nextW && this.h === nextH) return;
    this.w = nextW;
    this.h = nextH;
    this.mobile = this.w < 820;
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.G.uPixelRatio.value = this.dpr;
    if (this.readyFired) this.renderer.render(this.scene, this.camera);
  }

  /* ------------------------------ capture ---------------------------- */

  capture(opts: CaptureOpts): string {
    const { width, height } = opts;
    const scale = width > 900 ? 1.5 : 2;
    const rw = Math.round(width * scale);
    const rh = Math.round(height * scale);
    const rt = new THREE.WebGLRenderTarget(rw, rh);
    const savedWeights = { ...this.weights };
    const savedRoot = {
      x: this.root.position.x, y: this.root.position.y, s: this.root.scale.x,
    };
    const savedEco = this.scrollC.eco;
    const savedReveal = {
      s: this.G.uRevealSurf.value, d: this.G.uRevealDots.value,
      a: this.G.uRevealArcs.value, n: this.G.uRevealNodes.value,
      p: this.G.uPulseGate.value, st: this.G.uRevealStars.value,
    };
    const savedPR = this.G.uPixelRatio.value;
    const savedClear = new THREE.Color();
    this.renderer.getClearColor(savedClear);
    const savedAlpha = this.renderer.getClearAlpha();

    if (opts.concept) {
      const w = CONCEPT_WEIGHTS[opts.concept];
      this.weights = { ...w };
    }
    this.G.uRevealSurf.value = 1;
    this.G.uRevealDots.value = 1;
    this.G.uRevealArcs.value = 1;
    this.G.uRevealNodes.value = 1;
    this.G.uPulseGate.value = 1;
    this.G.uRevealStars.value = 1;
    if (opts.heroPose) {
      this.root.position.set(0, 0, 0);
      this.root.scale.setScalar(1);
      this.scrollC.eco = 0;
    }
    this.applyFrameState(0);
    this.G.uPixelRatio.value = rh / Math.max(1, this.h);

    const cam = this.camera.clone();
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
    if (opts.heroPose) {
      cam.position.set(0, 0.14, this.params.distance + (width < height ? 1.15 : 0.15));
      cam.lookAt(0, 0, 0);
    }
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(0x06060f, 1);
    this.renderer.render(this.scene, cam);
    const buf = new Uint8Array(rw * rh * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, rw, rh, buf);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(savedClear, savedAlpha);

    // herstellen
    this.weights = savedWeights;
    this.root.position.set(savedRoot.x, savedRoot.y, 0);
    this.root.scale.setScalar(savedRoot.s);
    this.scrollC.eco = savedEco;
    this.G.uRevealSurf.value = savedReveal.s;
    this.G.uRevealDots.value = savedReveal.d;
    this.G.uRevealArcs.value = savedReveal.a;
    this.G.uRevealNodes.value = savedReveal.n;
    this.G.uPulseGate.value = savedReveal.p;
    this.G.uRevealStars.value = savedReveal.st;
    this.G.uPixelRatio.value = savedPR;
    rt.dispose();

    const src = document.createElement("canvas");
    src.width = rw;
    src.height = rh;
    const sctx = src.getContext("2d")!;
    const img = sctx.createImageData(rw, rh);
    for (let y = 0; y < rh; y++) {
      const from = (rh - 1 - y) * rw * 4;
      img.data.set(buf.subarray(from, from + rw * 4), y * rw * 4);
    }
    sctx.putImageData(img, 0, 0);
    const dst = document.createElement("canvas");
    dst.width = width;
    dst.height = height;
    const dctx = dst.getContext("2d")!;
    dctx.imageSmoothingQuality = "high";
    dctx.drawImage(src, 0, 0, width, height);
    return dst.toDataURL(opts.format ?? "image/jpeg", 0.92);
  }

  exportPNG(): string {
    this.renderer.render(this.scene, this.camera);
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext("2d")!;
    const g = ctx.createRadialGradient(
      out.width * 0.5, out.height * 0.42, out.height * 0.1,
      out.width * 0.5, out.height * 0.5, out.height * 0.95
    );
    g.addColorStop(0, "#0b0b1e");
    g.addColorStop(1, "#05050c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(this.canvas, 0, 0);
    return out.toDataURL("image/png");
  }

  benchmark(concept: ConceptId): Promise<BenchResult> {
    const token = ++this.benchToken;
    this.setConcept(concept);
    return new Promise((resolve) => {
      this.bench = {
        phase: "settle",
        until: this.clock + 0.7,
        start: 0, frames: 0, worst: 0,
        resolve: (r) => { if (token === this.benchToken) resolve(r); },
      };
      // vangnet als de loop gepauzeerd is of het apparaat extreem traag
      setTimeout(() => {
        if (this.bench && token === this.benchToken) {
          this.bench = null;
          resolve({ fps: 0, ms: 0, worst: 0 });
        }
      }, 20000);
    });
  }

  cancelBenchmark() {
    const b = this.bench;
    this.bench = null;
    if (b) b.resolve({ fps: 0, ms: 0, worst: 0 });
    this.benchToken++;
  }

  /* ------------------------------- loop ------------------------------ */

  private start() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastT = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private applyFrameState(dt: number) {
    const p = this.params;
    const w = this.weights;
    const eco = ss(0, 1, this.scrollC.eco);
    const net = p.network ? 1 : 0;
    const ghost = p.wireframe ? 0.32 : 1;

    this.mats.surface.uniforms.uOpacity.value = (w.A + w.C * 0.76) * (1 - eco * 0.5) * ghost;
    this.mats.land.uniforms.uOpacity.value = (w.A * 0.34 + w.C) * (1 - eco * 0.55);
    this.mats.shell.uniforms.uOpacity.value = (w.B * 0.95 + w.C * 0.22) * (0.2 + 0.8 * p.particles) * (1 - eco * 0.6);
    this.mats.cloud.uniforms.uOpacity.value = (w.B * 0.6 + w.C * 0.5 + w.A * 0.2) * p.particles * (1 - eco * 0.35);
    this.mats.arcs.uniforms.uOpacity.value = net * (1 - eco * 0.82);
    this.mats.minor.uniforms.uOpacity.value = net * 0.85 * (1 - eco);
    this.mats.markers.uniforms.uOpacity.value = 1;
    this.mats.markers.uniforms.uHighlight.value = this.highlight;
    this.mats.markers.uniforms.uScale.value = 1 + eco * 0.5;
    this.mats.spokes.uniforms.uOpacity.value = eco * 0.9;
    this.mats.atmo.uniforms.uIntensity.value = p.atmosphere * (w.A * 0.85 + w.B * 0.5 + w.C) * p.glow;
    this.mats.stars.uniforms.uOpacity.value = p.stars ? 1 : 0;

    const wireO = w.B * 0.34 + w.C * 0.025 + (p.wireframe ? 0.3 : 0);
    this.ringMats[0].opacity = wireO * this.G.uRevealDots.value;
    const ringO = (w.B * 0.42 + w.C * 0.15) * (1 - eco * 0.5);
    for (let i = 1; i < 4; i++) {
      this.ringMats[i].opacity = ringO * this.G.uRevealArcs.value * (i === 3 ? 0.7 : 1);
    }
    this.orbitMat.opacity = eco * 0.3 * this.G.uRevealArcs.value;
    this.glowSprite.material.opacity = 0.3 * p.glow * (w.A * 0.8 + w.B * 0.55 + w.C) * this.G.uRevealSurf.value * (1 + eco * 0.5);
    this.coreSprite.material.opacity = eco * 0.75 * p.glow;

    this.objs.surface.visible = this.mats.surface.uniforms.uOpacity.value > 0.02;
    this.objs.land.visible = this.mats.land.uniforms.uOpacity.value > 0.02;
    this.objs.shell.visible = this.mats.shell.uniforms.uOpacity.value > 0.02;
    this.objs.cloud.visible = this.mats.cloud.uniforms.uOpacity.value > 0.02;
    this.objs.wire.visible = this.ringMats[0].opacity > 0.015;
    this.rings.forEach((r, i) => (r.visible = this.ringMats[i + 1].opacity > 0.015));
    this.objs.arcs.visible = this.mats.arcs.uniforms.uOpacity.value > 0.02;
    this.objs.minor.visible = this.mats.minor.uniforms.uOpacity.value > 0.02;
    this.objs.spokes.visible = eco > 0.02;
    this.objs.orbit.visible = this.orbitMat.opacity > 0.015;
    this.objs.stars.visible = p.stars;

    // ringprecessie
    if (!this.reduced) {
      this.rings.forEach((r) => { r.rotation.z += r.userData.sp * dt; });
      this.cloud.rotation.y += dt * 0.02;
    }

    this.updateMarkers(eco);
  }

  private updateMarkers(eco: number) {
    const geo = (this.objs.markers as THREE.Points).geometry;
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const t = this.clock;
    const orbitR = 2.05;
    for (let i = 0; i < PRODUCTS.length; i++) {
      const pr = PRODUCTS[i];
      const [ax, ay, az] = latLonToVec3(pr.lat, pr.lon, 1.03);
      const c = Math.cos(this.spinAngle);
      const s = Math.sin(this.spinAngle);
      const sx = ax * c + az * s;
      const sz = -ax * s + az * c;
      const ang = (i / PRODUCTS.length) * Math.PI * 2 + (this.reduced ? 0 : t * 0.04) + 0.4;
      const ox = Math.cos(ang) * orbitR;
      const oy = Math.sin(ang * 2 + 0.7) * 0.14;
      const oz = Math.sin(ang) * orbitR;
      const x = lerp(sx, ox, eco);
      const y = lerp(ay, oy, eco);
      const z = lerp(sz, oz, eco);
      pos.setXYZ(i, x, y, z);
      this.markerPos[i].set(x, y, z);
    }
    pos.needsUpdate = true;

    // spaken bijwerken
    const spGeo = (this.objs.spokes as THREE.LineSegments).geometry;
    const spPos = spGeo.getAttribute("position") as THREE.BufferAttribute;
    const SPK = 24;
    if (eco > 0.02) {
      for (let i = 0; i < PRODUCTS.length; i++) {
        const end = this.markerPos[i];
        this.tmpV.copy(end).normalize().multiplyScalar(1.02);
        for (let sg = 0; sg < SPK; sg++) {
          for (const k of [sg, sg + 1]) {
            const tt = k / SPK;
            this.tmpV2.copy(this.tmpV).lerp(end, tt);
            const lift = Math.sin(Math.PI * tt) * 0.12;
            this.tmpV2.addScaledVector(this.tmpV2.clone().normalize(), lift);
            spPos.setXYZ(i * SPK * 2 + sg * 2 + (k === sg ? 0 : 1), this.tmpV2.x, this.tmpV2.y, this.tmpV2.z);
          }
        }
      }
      spPos.needsUpdate = true;
    }
  }

  private updateLabels() {
    const camPos = this.camera.position;
    this.tmpV2.setFromMatrixPosition(this.root.matrixWorld);
    const globeDist = camPos.distanceTo(this.tmpV2);
    const globeR = this.root.scale.x;
    const eco = this.scrollC.eco;
    const baseO = ss(0.3, 0.7, eco) * this.scrollC.fade;
    for (let i = 0; i < PRODUCTS.length; i++) {
      this.tmpV.copy(this.markerPos[i]);
      (this.objs.markers as THREE.Points).localToWorld(this.tmpV);
      const world = this.tmpV.clone();
      this.tmpV.project(this.camera);
      const l = this.labels[i];
      l.x = (this.tmpV.x * 0.5 + 0.5) * this.w;
      l.y = (-this.tmpV.y * 0.5 + 0.5) * this.h;
      let o = Math.max(baseO, this.highlight === i || this.hover === i ? 1 : 0);
      o *= this.G.uRevealNodes.value as number;
      const dm = camPos.distanceTo(world);
      this.markerFront[i] = true;
      if (dm > globeDist + 0.1) {
        const dirM = world.clone().sub(camPos).normalize();
        const dirG = this.tmpV2.clone().sub(camPos).normalize();
        if (dirM.angleTo(dirG) < Math.asin(Math.min(0.99, globeR / globeDist))) {
          o *= 0.15;
          this.markerFront[i] = false;
        }
      }
      l.o = o * this.scrollC.fade * (this.visibleProducts[i] ? 1 : 0);
      if (!this.visibleProducts[i]) this.markerFront[i] = false;
      l.s = Math.min(1.15, Math.max(0.7, 3.6 / dm));
    }
    this.events.onLabels?.(this.labels);

    // AI-kern: het midden van de globe, zichtbaar in de ecosysteem-fase
    if (this.events.onCore) {
      this.tmpV.copy(this.tmpV2).project(this.camera);
      this.core.x = (this.tmpV.x * 0.5 + 0.5) * this.w;
      this.core.y = (-this.tmpV.y * 0.5 + 0.5) * this.h;
      this.core.o = ss(0.5, 0.92, eco) * this.scrollC.fade * (this.G.uRevealNodes.value as number);
      this.core.s = Math.min(1.15, Math.max(0.7, (globeR / globeDist) * 9));
      this.events.onCore(this.core);
    }
  }

  private frame(t: number) {
    const dtReal = (t - this.lastT) / 1000 || 0.016;
    // Tijdens de intro mag één hapering (shader-compilatie bij de eerste frames)
    // de klok niet laten springen: anders staat de globe er ineens in plaats van op te komen.
    const dtRaw = !this.reduced && this.clock < 4.5 ? Math.min(dtReal, 0.34) : dtReal;
    const dt = Math.min(0.05, dtRaw);
    this.lastT = t;
    this.clock += dtRaw; // animatietijd = echte tijd, ook op trage apparaten
    const timeScale = this.reduced ? 0.3 : 1;
    this.G.uTime.value = this.clock * timeScale;

    // intro-reveal
    const c = this.reduced ? 100 : this.clock;
    this.G.uRevealSurf.value = ss(0.15, 1.35, c);
    this.G.uRevealDots.value = ss(1.0, 2.7, c);
    this.G.uRevealArcs.value = ss(2.2, 3.5, c);
    this.G.uRevealNodes.value = ss(2.6, 3.7, c);
    this.G.uPulseGate.value = ss(3.3, 4.3, c);
    this.G.uRevealStars.value = ss(0, 1.8, c);
    // concept-gewichten (framerate-onafhankelijke exponentiële demping)
    const target = CONCEPT_WEIGHTS[this.concept];
    const k = 1 - Math.exp(-dtRaw * 3.6);
    this.weights.A += (target.A - this.weights.A) * k;
    this.weights.B += (target.B - this.weights.B) * k;
    this.weights.C += (target.C - this.weights.C) * k;

    // scroll-demping
    const sk = 1 - Math.exp(-dtRaw * (this.reduced ? 12 : 4.2));
    this.scrollC.cam += (this.scrollT.cam - this.scrollC.cam) * sk;
    this.scrollC.eco += (this.scrollT.eco - this.scrollC.eco) * sk;
    this.scrollC.fade += (this.scrollT.fade - this.scrollC.fade) * (1 - Math.exp(-dtRaw * 6));
    const cam = this.scrollC.cam;
    const eco = ss(0, 1, this.scrollC.eco);

    // parallax
    const pk = 1 - Math.exp(-dtRaw * 2.6);
    const pAmt = this.reduced ? 0 : this.params.parallax;
    this.par.x += (this.pointer.x * pAmt - this.par.x) * pk;
    this.par.y += (this.pointer.y * pAmt - this.par.y) * pk;

    // spin
    if (this.spinTarget !== null) {
      const diff = this.spinTarget - this.spinAngle;
      this.spinAngle += diff * (1 - Math.exp(-dtRaw * 3));
      if (Math.abs(diff) < 0.004) this.spinTarget = null;
    } else if (!this.dragging) {
      const auto = this.params.autoRotate && this.clock > this.autoResume ? 1 : 0;
      this.spinAngle += dt * (this.params.speed * 0.115 * auto * (1 - eco * 0.8) + this.spinVel);
      this.spinVel *= Math.exp(-2.6 * dt);
    }
    this.spin.rotation.y = this.spinAngle;

    // camera & layout
    const fx = this.mobile ? xMobile : xDesktop;
    const fy = this.mobile ? yMobile : yDesktop;
    const fs = this.mobile ? sMobile : sDesktop;
    if (this.layout === "framed") {
      this.root.position.x = 0;
      this.root.position.y = 0;
      this.root.scale.setScalar(0.94 * (1 - eco * 0.24));
    } else {
      this.root.position.x = fx(cam);
      this.root.position.y = fy(cam);
      this.root.scale.setScalar(fs(cam) * (1 - eco * 0.24));
    }
    this.tilt.rotation.x = (this.layout === "framed" ? 0.445 : 0.26) + cam * 0.32 + eco * 0.1 + this.par.y * 0.07;
    this.tilt.rotation.z = -0.1 - this.par.x * 0.05;
    this.tilt.rotation.y = this.par.x * 0.09;

    const dist = this.params.distance * (1 + cam * 0.36) + eco * 0.5 + (this.mobile && this.layout === "scene" ? 0.75 : 0);
    this.camera.position.set(this.par.x * 0.16, 0.12 + cam * 0.22 - this.par.y * 0.12, dist);
    this.camera.lookAt(this.root.position.x * 0.22, this.root.position.y * 0.25, 0);

    // Reallocation clears the WebGL buffer. Only resize at the start of the next draw,
    // never after rendering a frame that the compositor has not yet presented.
    if (this.G.uPixelRatio.value !== this.dpr) this.applyQualityDpr();
    this.applyFrameState(dt);
    this.renderer.render(this.scene, this.camera);
    if (!this.readyFired && c > 4.3) {
      this.readyFired = true;
      this.events.onReady?.();
    }

    this.scene.updateMatrixWorld();
    this.updateLabels();

    // benchmark
    if (this.bench) {
      if (this.bench.phase === "settle" && this.clock > this.bench.until) {
        this.bench.phase = "run";
        this.bench.start = t;
        this.bench.frames = 0;
      } else if (this.bench.phase === "run") {
        this.bench.frames++;
        this.bench.worst = Math.max(this.bench.worst, dt);
        const el = (t - this.bench.start) / 1000;
        if (el >= 2.6) {
          const r = {
            fps: this.bench.frames / el,
            ms: (el / this.bench.frames) * 1000,
            worst: this.bench.worst * 1000,
          };
          const res = this.bench.resolve;
          this.bench = null;
          res(r);
        }
      }
    }

    // statistieken + adaptieve kwaliteit
    const inst = 1 / Math.max(dtRaw, 0.001);
    const alpha = 1 - Math.exp(-dtRaw * 2.5);
    this.fpsEma = this.fpsEma * (1 - alpha) + inst * alpha;
    this.statTimer += dtRaw;
    if (this.statTimer > 0.5) {
      this.statTimer = 0;
      this.events.onStats?.({
        fps: Math.round(this.fpsEma),
        ms: Math.round((1000 / Math.max(1, this.fpsEma)) * 10) / 10,
        calls: this.renderer.info.render.calls,
        points: this.renderer.info.render.points,
        dpr: Math.round(this.dpr * 100) / 100,
      });
    }
    if (this.params.quality === "auto" && !this.bench) {
      this.adaptTimer += dtRaw;
      this.adaptCooldown = Math.max(0, this.adaptCooldown - dtRaw);
      if (this.adaptTimer > 1.6) {
        this.adaptTimer = 0;
        if (this.fpsEma < 44 && this.dpr > 1) {
          this.dpr = Math.max(1, this.dpr - 0.25);
          this.adaptCooldown = 5;
        } else if (this.fpsEma > 57 && this.dpr < this.dprCap && this.adaptCooldown === 0) {
          this.dpr = Math.min(this.dprCap, this.dpr + 0.25);
        }
      }
    }
  }

  private applyQualityDpr() {
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.G.uPixelRatio.value = this.dpr;
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.cancelBenchmark();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    window.removeEventListener("pointermove", this.onWindowMove);
    document.removeEventListener("visibilitychange", this.onVis);
    this.scene.traverse((o) => {
      const any = o as THREE.Mesh;
      if (any.geometry) any.geometry.dispose();
      const m = any.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
      else m?.dispose();
    });
    this.mats.surface.uniforms.uMask.value.dispose();
    this.glowSprite.material.map?.dispose();
    this.coreSprite.material.map?.dispose();
    this.renderer.dispose();
  }
}
