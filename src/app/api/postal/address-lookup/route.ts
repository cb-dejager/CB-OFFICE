import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { lookupPostalAddress } from "@/lib/postal/address-lookup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const querySchema = z.object({
  country: z.enum(["NL", "DE"]),
  postalCode: z.string().trim().min(4).max(12),
  street: z.string().trim().max(100).optional(),
  houseNumber: z.string().trim().max(24).optional(),
}).strict();

export async function GET(req: Request) {
  const limited = rateLimit(`address-lookup:${clientIp(req)}`, 40, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "address_lookup_rate_limited");

  const params = new URL(req.url).searchParams;
  const input = querySchema.safeParse({
    country: params.get("country"),
    postalCode: params.get("postalCode"),
    ...(params.has("street") ? { street: params.get("street") } : {}),
    ...(params.has("houseNumber") ? { houseNumber: params.get("houseNumber") } : {}),
  });
  if (!input.success) return NextResponse.json({ results: [] }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (input.data.country === "NL" && !input.data.houseNumber) return NextResponse.json({ results: [] }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  if (input.data.country === "DE" && !input.data.street) return NextResponse.json({ results: [] }, { status: 400, headers: { "Cache-Control": "private, no-store" } });

  try {
    const results = await lookupPostalAddress(input.data);
    return NextResponse.json({ results }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    // Address lookups are an optional convenience. Do not log or persist the
    // entered address, and keep manual entry available if a provider is down.
    return NextResponse.json({ error: "address_lookup_unavailable", results: [] }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
