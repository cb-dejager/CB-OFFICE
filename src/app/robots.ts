import type { MetadataRoute } from "next";

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://next.collabrains.nl").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/bestellen",
          "/gratis",
          "/support",
          "/roadmap",
          "/impressum",
          "/datenschutz",
          "/agb",
          "/widerrufsrecht",
          "/cookie-einstellungen",
          "/barrierefreiheit",
          "/login",
          "/juridisch",
        ],
        disallow: [
          "/dashboard",
          "/generator",
          "/brieven",
          "/contacten",
          "/clienten",
          "/bestellingen",
          "/checkout",
          "/profiel",
          "/sjablonen",
          "/agenda",
          "/voertuigen",
          "/admin",
          "/portal",
          "/v1",
          "/api/",
        ],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
    host: BASE_URL,
  };
}
