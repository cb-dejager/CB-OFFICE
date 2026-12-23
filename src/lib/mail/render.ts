/** HTML → PDF with headless Chromium. Content is our own escaped template; all network access is blocked. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import { LetterRuleError } from "./letter";

export const MAX_PAGES = 4;

let fontCache: Promise<{ regular: string; bold: string }> | undefined;
export function letterFonts() {
  const read = (name: string) => readFile(path.join(process.cwd(), "node_modules/pdfjs-dist/standard_fonts", name), "base64");
  return (fontCache ??= Promise.all([read("LiberationSans-Regular.ttf"), read("LiberationSans-Bold.ttf")]).then(([regular, bold]) => ({ regular, bold })));
}

let browser: Promise<Browser> | undefined;
async function sharedBrowser(): Promise<Browser> {
  if (browser && (await browser.catch(() => null))?.isConnected()) return browser;
  browser = chromium.launch({
    executablePath: process.env.MAIL_CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--font-render-hinting=none"],
  });
  return browser;
}

export async function closeRenderer() {
  await (await browser?.catch(() => null))?.close();
  browser = undefined;
}

/**
 * Runs inside the page: rejects address lines that are too wide and moves text that does not fit
 * onto follow-up pages. Passed as a string so bundlers cannot inject helpers into it.
 */
const PAGINATE = `(maxPages) => {
  if ([...document.querySelectorAll("[data-fit]")].some((el) => el.scrollWidth > el.clientWidth + 1)) return "address_line_too_long";
  let flow = document.querySelector(".flow");
  if (!flow) return "";
  let pages = 1;
  const overflows = () => flow.scrollHeight > flow.clientHeight + 1;
  const queue = [...flow.children];
  queue.forEach((el) => el.remove());
  const newPage = () => {
    const page = document.createElement("section");
    page.className = "page";
    page.innerHTML = document.querySelector(".page").innerHTML.match(/<div class="mark"[^>]*><\\/div>/g).join("");
    flow = document.createElement("div");
    flow.className = "flow";
    flow.style.cssText = "position:absolute;left:25mm;top:25mm;width:165mm;height:252mm";
    page.append(flow);
    document.body.append(page);
    pages++;
  };
  while (queue.length) {
    const el = queue.shift();
    flow.append(el);
    if (!overflows()) continue;
    if (el.classList.contains("split")) {
      const words = el.textContent.split(/(?<=\\s)/);
      let low = 0, high = words.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        el.textContent = words.slice(0, mid).join("");
        if (overflows()) high = mid - 1; else low = mid;
      }
      if (low > 0) {
        el.textContent = words.slice(0, low).join("");
        const rest = el.cloneNode();
        rest.textContent = words.slice(low).join("");
        queue.unshift(rest);
      } else { el.textContent = words.join(""); el.remove(); queue.unshift(el); }
    } else { el.remove(); queue.unshift(el); }
    if (pages >= maxPages) return "letter_too_long";
    if (!flow.children.length && flow.style.height === "252mm") return "letter_too_long";
    newPage();
  }
  const all = [...document.querySelectorAll(".page")];
  if (all.length > 1) all.forEach((page, i) => page.insertAdjacentHTML("beforeend", '<p style="position:absolute;right:20mm;bottom:10mm;font-size:9pt">Seite ' + (i + 1) + ' von ' + all.length + '</p>'));
  return "";
}`;

export async function renderPdf(html: string): Promise<Buffer> {
  const context = await (await sharedBrowser()).newContext();
  try {
    const page = await context.newPage();
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate("document.fonts.ready.then(() => true)");
    const problem = await page.evaluate<string>(`(${PAGINATE})(${MAX_PAGES})`);
    if (problem) throw new LetterRuleError(problem);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, scale: 1, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
  } finally {
    await context.close();
  }
}
