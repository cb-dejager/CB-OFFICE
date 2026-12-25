/* ------------------------------------------------------------------ */
/*  Procedurele continenten — compacte polygoondata, geen assets.       */
/*  CONTINENTS is pure JSON (lon,lat) zodat de data los te testen is.   */
/* ------------------------------------------------------------------ */

/*__CONTINENTS_START__*/
export const CONTINENTS: number[][][] = [
  [[-168,66],[-165,60],[-158,58],[-152,60],[-148,60],[-140,60],[-135,57],[-130,54],[-125,49],[-124,43],[-120,34],[-115,30],[-110,24],[-105,20],[-97,16],[-94,16],[-90,14],[-87,13],[-83,9],[-80,9],[-83,10],[-83,15],[-88,16],[-87,21],[-90,21],[-91,19],[-97,22],[-97,26],[-94,29],[-90,29],[-84,30],[-83,28],[-81,25],[-80,27],[-81,31],[-76,35],[-74,40],[-70,42],[-66,44],[-60,46],[-64,49],[-58,51],[-55,52],[-60,55],[-64,58],[-68,58],[-70,61],[-78,62],[-85,66],[-90,69],[-95,72],[-110,73],[-125,71],[-135,69],[-155,71],[-162,69],[-168,66]],
  [[-45,60],[-42,62],[-40,65],[-32,68],[-22,70],[-20,74],[-25,78],[-35,80],[-55,82],[-62,81],[-68,78],[-60,75],[-54,70],[-52,65],[-45,60]],
  [[-78,7],[-75,10],[-72,12],[-68,11],[-63,10],[-60,8],[-52,5],[-50,0],[-44,-3],[-38,-5],[-35,-8],[-38,-13],[-40,-20],[-48,-26],[-53,-33],[-58,-38],[-62,-41],[-65,-45],[-68,-50],[-69,-54],[-71,-54],[-73,-50],[-73,-45],[-71,-38],[-71,-30],[-70,-20],[-75,-15],[-79,-8],[-81,-4],[-80,1],[-78,7]],
  [[-6,35],[0,37],[10,37],[11,33],[19,32],[25,32],[32,31],[34,28],[37,22],[40,16],[43,11],[48,11],[51,10],[46,5],[41,-1],[40,-7],[36,-14],[35,-20],[33,-26],[28,-33],[20,-35],[17,-33],[15,-27],[12,-18],[13,-10],[9,-2],[9,4],[6,4],[0,5],[-5,5],[-8,4],[-13,8],[-17,12],[-17,15],[-16,20],[-13,26],[-9,31],[-6,35]],
  [[-9,37],[-9,43],[-2,44],[-1,46],[-4,48],[-2,49],[2,51],[5,53],[8,55],[8,57],[11,57],[13,55],[18,55],[21,56],[24,58],[28,60],[30,62],[28,65],[25,68],[28,70],[31,70],[40,67],[45,66],[50,67],[60,68],[60,60],[55,55],[50,50],[48,46],[42,45],[38,44],[34,42],[29,41],[26,40],[23,38],[20,40],[16,41],[14,44],[12,44],[14,42],[16,40],[15,38],[12,38],[10,42],[6,43],[3,42],[0,40],[-2,37],[-6,36],[-9,37]],
  [[40,67],[45,66],[50,67],[60,68],[70,70],[80,72],[95,74],[110,74],[125,72],[140,72],[150,70],[160,70],[170,68],[178,66],[178,62],[170,60],[162,58],[158,52],[150,55],[142,52],[140,48],[135,44],[130,42],[127,39],[122,37],[120,32],[122,28],[118,24],[112,20],[108,16],[106,10],[103,8],[100,12],[98,16],[94,18],[90,22],[88,20],[85,18],[80,12],[77,8],[74,14],[70,20],[66,24],[60,24],[56,26],[52,28],[48,28],[50,25],[54,24],[58,22],[58,18],[54,17],[50,14],[44,12],[42,15],[40,18],[36,25],[34,28],[34,31],[36,34],[36,36],[30,36],[27,37],[29,41],[34,42],[38,44],[42,45],[48,46],[50,50],[55,55],[60,60],[60,68],[40,67]],
  [[-5,50],[-3,53],[-5,58],[-2,58],[0,53],[1,51],[-5,50]],
  [[-10,52],[-8,55],[-6,54],[-6,52],[-10,52]],
  [[-22,64],[-15,64],[-14,66],[-20,66],[-22,64]],
  [[130,31],[133,34],[137,35],[140,36],[141,40],[142,44],[145,44],[143,42],[140,38],[136,33],[131,30],[130,31]],
  [[95,5],[99,2],[103,-2],[106,-6],[103,-5],[98,1],[95,5]],
  [[109,1],[113,4],[117,6],[119,1],[116,-3],[111,-2],[109,1]],
  [[105,-6],[110,-7],[114,-8],[112,-9],[107,-8],[105,-6]],
  [[131,-1],[136,-2],[141,-3],[146,-6],[150,-9],[144,-8],[138,-7],[133,-4],[131,-1]],
  [[120,18],[122,16],[124,12],[126,8],[123,10],[121,14],[120,18]],
  [[44,-12],[48,-14],[50,-17],[48,-23],[45,-25],[43,-21],[43,-16],[44,-12]],
  [[172,-34],[176,-38],[178,-38],[174,-42],[168,-46],[166,-45],[170,-40],[172,-34]],
  [[114,-22],[114,-26],[115,-33],[118,-35],[124,-33],[130,-32],[136,-35],[140,-38],[147,-39],[150,-37],[153,-32],[153,-27],[151,-24],[146,-19],[142,-11],[137,-12],[135,-15],[131,-12],[126,-14],[122,-17],[114,-22]],
  [[145,-41],[148,-41],[148,-43],[146,-44],[145,-41]],
  [[-84,22],[-79,22],[-75,20],[-78,20],[-84,21],[-84,22]]
];
/*__CONTINENTS_END__*/

export interface LandData {
  mask: HTMLCanvasElement;   // equirectangulair landmasker
  points: Float32Array;      // xyz op eenheidsbol (alleen land)
  phases: Float32Array;      // random fase per punt
  count: number;
}

let cachedMask: HTMLCanvasElement | null = null;
let cachedLand: LandData | null = null;

const W = 2048;
const H = 1024;

/** Optional high-resolution coastline mask (Natural Earth, 1:50m). The original
 * polygons below remain the offline fallback. Positive longitude is east/right. */
export function prepareCoasts(source: CanvasImageSource) {
  if (cachedMask) return;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.translate(W, 0);
  context.scale(-1, 1);
  context.drawImage(source, 0, 0, W, H);
  cachedMask = canvas;
}

export function buildLandMask(): HTMLCanvasElement {
  if (cachedMask) return cachedMask;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fff";
  for (const poly of CONTINENTS) {
    ctx.beginPath();
    poly.forEach(([lon, lat], i) => {
      const x = ((180 - lon) / 360) * W;
      const y = ((90 - lat) / 180) * H;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  }
  // Antarctica als zachte band onderaan
  const grad = ctx.createLinearGradient(0, H * 0.88, 0, H);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.85)");
  grad.addColorStop(1, "#fff");
  ctx.fillStyle = grad;
  ctx.fillRect(0, H * 0.88, W, H * 0.12);
  cachedMask = cv;
  return cv;
}

/** Fibonacci-verdeling over de bol; behoud alleen landpunten. */
export function sampleLand(maxSpherePoints = 82000): LandData {
  if (cachedLand) return cachedLand;
  const mask = buildLandMask();
  const ctx = mask.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, W, H).data;
  const pos: number[] = [];
  const ph: number[] = [];
  const GA = Math.PI * (3 - Math.sqrt(5));
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < maxSpherePoints; i++) {
    const y = 1 - (2 * (i + 0.5)) / maxSpherePoints;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * GA;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const lat = Math.asin(y) * (180 / Math.PI);
    const lon = Math.atan2(z, x) * (180 / Math.PI);
    const px = Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W)));
    const py = Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H)));
    if (img[(py * W + px) * 4] > 110) {
      pos.push(x, y, z);
      ph.push(rnd());
    }
  }
  cachedLand = {
    mask,
    points: new Float32Array(pos),
    phases: new Float32Array(ph),
    count: ph.length,
  };
  return cachedLand;
}

/** lat/lon (graden) → positie op bol met straal r. Zelfde mapping als de shaders. */
export function latLonToVec3(lat: number, lon: number, r = 1): [number, number, number] {
  const la = (lat * Math.PI) / 180;
  const lo = (-lon * Math.PI) / 180;
  return [r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), r * Math.cos(la) * Math.sin(lo)];
}
