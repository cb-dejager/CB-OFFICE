/* ------------------------------------------------------------------ */
/*  CollaBrains — The Connected World · gedeelde data & configuratie   */
/* ------------------------------------------------------------------ */

export type ConceptId = "A" | "B" | "C";
export type PaletteId = "nebula" | "aurora" | "solar" | "glacier";
export type Quality = "auto" | "high" | "medium" | "low";

export interface GlobeParams {
  speed: number;        // rotatiesnelheid 0..2
  density: number;      // puntdichtheid continenten 0.15..1
  particles: number;    // zwevende deeltjes 0..1
  pulseSpeed: number;   // lichtpuls-snelheid 0..2.5
  glow: number;         // bloom/gloed intensiteit 0..2
  atmosphere: number;   // atmosfeer intensiteit 0..2
  distance: number;     // camera-afstand 2.6..6
  parallax: number;     // muis-parallax 0..1
  palette: PaletteId;
  network: boolean;
  pulses: boolean;
  stars: boolean;
  autoRotate: boolean;
  wireframe: boolean;
  quality: Quality;
}

export const DEFAULT_PARAMS: GlobeParams = {
  speed: 0.245,
  density: 1.0,
  particles: 0.55,
  pulseSpeed: 1.0,
  glow: 1.26,
  atmosphere: 1.18,
  distance: 3.55,
  parallax: 0.44,
  palette: "nebula",
  network: true,
  pulses: true,
  stars: true,
  autoRotate: true,
  wireframe: false,
  quality: "auto",
};

/* ----------------------------- palette ---------------------------- */

export interface Palette {
  id: PaletteId;
  label: string;
  a: string; // violet / dominant
  b: string; // cyaan
  c: string; // magenta
  atmo: string;
  swatch: string[];
}

export const PALETTES: Palette[] = [
  { id: "nebula",  label: "Nebula",  a: "#905bff", b: "#359aff", c: "#d66cf7", atmo: "#8051ff", swatch: ["#905bff", "#359aff", "#d66cf7"] },
  { id: "aurora",  label: "Aurora",  a: "#3a7bff", b: "#14f1c6", c: "#a3ff5e", atmo: "#2bd9c8", swatch: ["#3a7bff", "#14f1c6", "#a3ff5e"] },
  { id: "solar",   label: "Solar",   a: "#b26bff", b: "#ffb347", c: "#ff3d9a", atmo: "#ff5f9e", swatch: ["#b26bff", "#ffb347", "#ff3d9a"] },
  { id: "glacier", label: "Glacier", a: "#4f8dff", b: "#55ffe1", c: "#9bd8ff", atmo: "#6fb6ff", swatch: ["#4f8dff", "#55ffe1", "#9bd8ff"] },
];

export const paletteById = (id: PaletteId): Palette =>
  PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/* ---------------------------- producten --------------------------- */

export interface Product {
  id: string;
  name: string;
  tag: string;
  desc: string;
  long: string;
  color: string;
  icon: string;
  city: string;
  lat: number;
  lon: number;
  features: string[];
  users: string;
  uptime: string;
}

export const PRODUCTS: Product[] = [
  {
    id: "webstudio", name: "WebStudio", tag: "Sites & shops die converteren",
    desc: "Bouw razendsnelle websites en webshops op dezelfde kern als de rest van je organisatie.",
    long: "WebStudio is het creatieve hart van het platform: een visuele builder die publiceert naar een edge-netwerk, met formulieren, betalingen en content die direct samenvloeien met Business en Connect.",
    color: "#22d3ee", icon: "webstudio", city: "Amsterdam", lat: 52.37, lon: 4.9,
    features: ["Visuele builder met design tokens", "Edge-rendering, 100/100 Lighthouse als doel", "Native koppeling met Business & Connect"],
    users: "2.4k sites", uptime: "99,99%",
  },
  {
    id: "rental", name: "Rental Manager", tag: "Verhuur zonder ruis",
    desc: "Van aanvraag tot borgretour: de volledige verhuurcyclus in één helder dashboard.",
    long: "Rental Manager orkestreert woningen, contracten, inspecties en onderhoud. Elke gebeurtenis landt als datapuls in de centrale kern, zodat Estate en Business altijd dezelfde waarheid zien.",
    color: "#a78bfa", icon: "rental", city: "Singapore", lat: 1.35, lon: 103.82,
    features: ["Contracten & digitale ondertekening", "Inspecties met fotodossier", "Automatische huurindexering"],
    users: "38k units", uptime: "99,98%",
  },
  {
    id: "salon", name: "Salon", tag: "Agenda die zichzelf vult",
    desc: "Boekingen, kassa en klantrelaties voor salons die willen groeien zonder gedoe.",
    long: "Salon verbindt online boeken, stoelbezetting en voorraad met slimme herhaalafspraken. No-shows dalen door herinneringen via Connect, terwijl omzet live doorstroomt naar Business.",
    color: "#e879f9", icon: "salon", city: "Tokyo", lat: 35.68, lon: 139.69,
    features: ["Online boekingen 24/7", "Stoel- en personeelsplanning", "No-show reductie via Connect-flows"],
    users: "1.9k salons", uptime: "99,97%",
  },
  {
    id: "estate", name: "Estate", tag: "Vastgoed in beweging",
    desc: "Portefeuillebeheer, taxaties en onderhoud — realtime verbonden met Rental Manager.",
    long: "Estate geeft portefeuille-managers één kaart van de wereld: objecten, waarden, onderhoud en documenten. Mutaties sincroniseren direct met Rental Manager en de financiële kern in Business.",
    color: "#69caff", icon: "estate", city: "Dubai", lat: 25.2, lon: 55.27,
    features: ["Portefeuillekaart & waardes", "Onderhoudsplanning met SLA's", "Documentkluis per object"],
    users: "€4,2 mld AUV", uptime: "99,99%",
  },
  {
    id: "business", name: "Business", tag: "De financiële zenuwbaan",
    desc: "Facturatie, rapportage en cashflow als kloppend hart van elke organisatie.",
    long: "Business verzamelt elke transactie uit alle producten en vertaalt die naar facturen, btw-aangiftes en dashboards. Eén grootboek, acht producten, nul dubbele invoer.",
    color: "#4f8dff", icon: "business", city: "New York", lat: 40.71, lon: -74.0,
    features: ["Eén grootboek voor alle producten", "Automatische facturatie & btw", "Realtime cashflow-dashboards"],
    users: "12k bedrijven", uptime: "99,99%",
  },
  {
    id: "connect", name: "Connect", tag: "Gesprekken die landen",
    desc: "Omnichannel communicatie: WhatsApp, mail en chat in één tijdlijn per klant.",
    long: "Connect bundelt alle kanalen tot één gesprek per relatie. Flows automatiseren opvolging, terwijl signalen uit Salon, Rental en WMO 360 bepalen welk bericht wanneer vertrekt.",
    color: "#ac88ff", icon: "connect", city: "Lagos", lat: 6.45, lon: 3.39,
    features: ["WhatsApp, e-mail & chat in één inbox", "No-code automatiseringsflows", "Gedeelde klanttijdlijn"],
    users: "9,1 mln berichten/mnd", uptime: "99,96%",
  },
  {
    id: "wmo360", name: "WMO 360", tag: "Zorg met overzicht",
    desc: "Gemeentelijke WMO-processen van melding tot beschikking, menselijk en compliant.",
    long: "WMO 360 ondersteunt gemeenten bij het hele traject: melding, onderzoek, beschikking en leverancier. Dossierveiligheid (AVG/NEN 7510) is ingebouwd, rapportages gaan direct naar Business.",
    color: "#a386ff", icon: "wmo", city: "Helsinki", lat: 60.17, lon: 24.94,
    features: ["Melding → beschikking in één flow", "AVG & NEN 7510 by design", "Leverancierskoppeling & inkoop"],
    users: "74 gemeenten", uptime: "99,98%",
  },
  {
    id: "kids", name: "Kids", tag: "Opvang die meekijkt",
    desc: "Kinderopvang van inschrijving tot ouderapp, met liefde voor detail en privacy.",
    long: "Kids regelt plaatsing, planning en facturatie voor kinderopvang, en houdt ouders warm met een dagboek-app. Bezetting en facturen stromen automatisch door naar Business.",
    color: "#fe92fa", icon: "kids", city: "São Paulo", lat: -23.55, lon: -46.63,
    features: ["Plaatsingsmotor met voorrangsregels", "Ouderapp met dagboek & foto's", "Automatische kindgebonden facturatie"],
    users: "63k kinderen", uptime: "99,97%",
  },
];

/* ------------------------- netwerk-steden ------------------------- */

export interface City { id: string; lat: number; lon: number; }

export const MINOR_CITIES: City[] = [
  { id: "lon", lat: 51.5, lon: -0.12 },
  { id: "sfo", lat: 37.77, lon: -122.42 },
  { id: "tor", lat: 43.65, lon: -79.38 },
  { id: "nai", lat: -1.29, lon: 36.82 },
  { id: "bom", lat: 19.08, lon: 72.88 },
  { id: "syd", lat: -33.87, lon: 151.21 },
  { id: "ber", lat: 52.52, lon: 13.4 },
  { id: "sel", lat: 37.57, lon: 126.98 },
  { id: "sha", lat: 31.23, lon: 121.47 },
  { id: "cpt", lat: -33.92, lon: 18.42 },
  { id: "mex", lat: 19.43, lon: -99.13 },
  { id: "par", lat: 48.86, lon: 2.35 },
];

/* ---------------------- nieuwe release · domeinen ------------------- */

export type ProductGroup = "all" | "commerce" | "property" | "care";

export const PRODUCT_GROUPS: { id: ProductGroup; label: string; hint: string }[] = [
  { id: "all", label: "Alles", hint: "Het complete ecosysteem" },
  { id: "commerce", label: "Commercie", hint: "Groei, klantcontact en omzet" },
  { id: "property", label: "Vastgoed", hint: "Beheer, verhuur en onderhoud" },
  { id: "care", label: "Zorg & opvang", hint: "Publieke processen en opvang" },
];

export const PRODUCT_GROUP_MAP: Record<string, Exclude<ProductGroup, "all">> = {
  webstudio: "commerce",
  salon: "commerce",
  business: "commerce",
  connect: "commerce",
  rental: "property",
  estate: "property",
  wmo360: "care",
  kids: "care",
};

export const cityById = (): Record<string, City> => {
  const map: Record<string, City> = {};
  PRODUCTS.forEach((p) => (map[p.id] = { id: p.id, lat: p.lat, lon: p.lon }));
  MINOR_CITIES.forEach((c) => (map[c.id] = c));
  return map;
};

export const LINKS: [string, string][] = [
  ["webstudio", "business"], ["webstudio", "lon"], ["webstudio", "ber"],
  ["webstudio", "connect"], ["webstudio", "estate"], ["webstudio", "wmo360"],
  ["business", "sfo"], ["business", "tor"], ["business", "kids"],
  ["business", "lon"], ["kids", "connect"], ["kids", "mex"],
  ["connect", "nai"], ["connect", "cpt"], ["nai", "estate"],
  ["estate", "bom"], ["estate", "rental"], ["bom", "rental"],
  ["rental", "salon"], ["rental", "syd"], ["rental", "sha"],
  ["salon", "sfo"], ["salon", "sel"], ["sel", "sha"],
  ["syd", "salon"], ["wmo360", "ber"], ["wmo360", "par"],
  ["ber", "business"], ["ber", "bom"], ["ber", "cpt"], ["lon", "kids"],
  ["par", "nai"], ["wmo360", "sha"], ["wmo360", "estate"], ["lon", "tor"],
];

/* --------------------------- battle mode -------------------------- */

export interface ConceptMeta {
  id: ConceptId;
  name: string;
  short: string;
  desc: string;
  traits: string[];
  scores: Record<CriterionId, number>;
}

export type CriterionId = "impact" | "cinema" | "fluid" | "perf" | "mobile" | "brand";

export const CRITERIA: { id: CriterionId; label: string; weight: number }[] = [
  { id: "impact", label: "Visuele impact", weight: 0.2 },
  { id: "cinema", label: "Cinematische kwaliteit", weight: 0.2 },
  { id: "fluid",  label: "Vloeiendheid", weight: 0.15 },
  { id: "perf",   label: "Technische performance", weight: 0.15 },
  { id: "mobile", label: "Mobiele bruikbaarheid", weight: 0.15 },
  { id: "brand",  label: "Merkherkenbaarheid", weight: 0.15 },
];

export const CONCEPTS: ConceptMeta[] = [
  {
    id: "A", name: "Realistic Digital Earth", short: "Realistisch",
    desc: "Een gedetailleerde nachtaarde: shader-oceanen, landmassa's met stadslichten, terminator-belichting en een netwerk van lichtbogen tussen continenten.",
    traits: ["Shader-aarde met dag/nacht-terminator", "Stadslichten op landmassa", "Fijne dot-matrix overlay"],
    scores: { impact: 8, cinema: 9, fluid: 9, perf: 8, mobile: 7, brand: 7 },
  },
  {
    id: "B", name: "Abstract Network Sphere", short: "Abstract",
    desc: "Een holografische bol van gelijkmatig verdeelde deeltjes, icosahedron-draad en precesserende ringen. Puur netwerk, maximale lichtheid.",
    traits: ["Fibonacci-deeltjesschil", "Icosahedron-draadmodel", "Drie precesserende halo-ringen"],
    scores: { impact: 8, cinema: 8, fluid: 10, perf: 9, mobile: 9, brand: 6 },
  },
  {
    id: "C", name: "Hybrid Connected World", short: "Hybride",
    desc: "Herkenbare continenten als lichtgevende dot-matrix over een donkere shader-kern, holografische lagen, vrije deeltjes en pulserende productroutes.",
    traits: ["Dot-continenten + donkere kern", "Holografische ringen & deeltjes", "Productmarkers met eigen accenten"],
    scores: { impact: 10, cinema: 10, fluid: 9, perf: 8, mobile: 8, brand: 10 },
  },
];

export const conceptScore = (c: ConceptMeta): number =>
  CRITERIA.reduce((s, cr) => s + c.scores[cr.id] * cr.weight, 0);

/* ---------------------------- verhaal ----------------------------- */

export const CHAPTERS = [
  {
    nr: "01", title: "Verbinden", kicker: "Verbindingen",
    body: "Elk product heeft een lichtpunt op dezelfde bol. De lijnen tonen waar de producten op elkaar aansluiten, over alle continenten heen.",
    stat: "27 routes · 6 continenten",
  },
  {
    nr: "02", title: "Orkestreren", kicker: "Lichtpulsen",
    body: "De pulsen over de routes zijn gebeurtenissen: een boeking in Tokyo, een factuur in New York, een beschikking in Helsinki. Ze lopen allemaal via dezelfde kern.",
    stat: "1 kern · 8 producten",
  },
  {
    nr: "03", title: "Schalen", kicker: "Ecosysteem",
    body: "Bij het uitzoomen wordt de globe de kern en draaien de producten eromheen. Zo groeit het platform mee met de organisatie, van salon tot gemeente.",
    stat: "8 producten · 1 kern",
  },
];