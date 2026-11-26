import { NextResponse } from "next/server";
import { tripPath } from "@/lib/big-events/app-link";

/**
 * `/app/big-events/<slug>` is the app's Universal Link (spec D11) for links
 * from outside biso.no; the trip page's own "Open in the app" uses the
 * `biso://` scheme instead (ruling R14). App versions that know the path
 * open the trip in the app; a browser — a desktop, or a phone without the
 * app — lands here and is sent on to the trip page, so the link never 404s
 * (Stage 4 C10).
 *
 * A route handler, not a page calling `redirect()`: with `cacheComponents`
 * a page flushes its shell with a 200 before the redirect runs, which turns
 * it into a client-side hop after hydration (see `varsling/route.ts`).
 * Temporary, because a later app release may handle the path itself.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const { slug } = await params;
  return NextResponse.redirect(new URL(tripPath(slug), request.url), 307);
}
