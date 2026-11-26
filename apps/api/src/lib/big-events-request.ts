import { createAdminClient } from "@repo/api/server";
import type { Users } from "@repo/api/types/appwrite";
import { type NextRequest, NextResponse } from "next/server";
import { createAuthenticatedClient } from "@/lib/auth";
import { applyCorsHeaders } from "@/lib/cors";

export type BigEventLocale = "no" | "en";

type Db = Awaited<ReturnType<typeof createAdminClient>>["db"];

export type BigEventsCaller =
  | { db: Db; locale: BigEventLocale; response?: undefined; userId: string }
  | { response: NextResponse };

/** JSON with the private no-store headers and CORS the app endpoints share. */
export function bigEventsJson(
  req: NextRequest,
  data: unknown,
  status = 200
): NextResponse {
  const response = NextResponse.json(data, { status });
  response.headers.set("Cache-Control", "private, no-store");
  return applyCorsHeaders(response, req.headers.get("origin"));
}

async function profileLocale(db: Db, userId: string): Promise<BigEventLocale> {
  try {
    const row = await db.getRow<Users>("app", "user", userId);
    return row.locale === "no" ? "no" : "en";
  } catch {
    // No profile row (404) or a failed read: English.
    return "en";
  }
}

/**
 * Who is asking and in which language (C8): the Bearer token's account, then
 * `?locale=no|en`, else the user row's locale (`"no"` is Norwegian, anything
 * else English).
 */
export async function resolveBigEventsCaller(
  req: NextRequest
): Promise<BigEventsCaller> {
  if (!req.headers.get("authorization")?.startsWith("Bearer ")) {
    return { response: bigEventsJson(req, { error: "unauthorized" }, 401) };
  }
  let userId: string;
  try {
    const { account } = await createAuthenticatedClient(req);
    userId = (await account.get()).$id;
  } catch {
    return { response: bigEventsJson(req, { error: "unauthorized" }, 401) };
  }
  const { db } = await createAdminClient();
  const asked = new URL(req.url).searchParams.get("locale");
  const locale =
    asked === "no" || asked === "en" ? asked : await profileLocale(db, userId);
  return { db, locale, userId };
}
