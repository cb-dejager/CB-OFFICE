import type { MetadataRoute } from "next";

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://next.collabrains.nl").replace(/\/$/, "");

/** Public pages only; private workspaces stay behind authentication. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: `${BASE_URL}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE_URL}/bestellen`, lastModified, changeFrequency: "weekly", priority: 0.9 },
    { url: `${BASE_URL}/gratis`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/scanner`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/pakket`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/support`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE_URL}/roadmap`, lastModified, changeFrequency: "weekly", priority: 0.6 },
    { url: `${BASE_URL}/impressum`, lastModified, changeFrequency: "yearly", priority: 0.4 },
    { url: `${BASE_URL}/datenschutz`, lastModified, changeFrequency: "yearly", priority: 0.4 },
    { url: `${BASE_URL}/agb`, lastModified, changeFrequency: "yearly", priority: 0.4 },
    { url: `${BASE_URL}/widerrufsrecht`, lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE_URL}/cookie-einstellungen`, lastModified, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE_URL}/barrierefreiheit`, lastModified, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE_URL}/login`, lastModified, changeFrequency: "monthly", priority: 0.5 },
  ];
}
