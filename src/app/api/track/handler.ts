import { requestIsHttps } from "@/lib/security/visitor";
import { NextResponse } from "next/server";
import { trackSchema } from "@/lib/validation/schemas";
import { isSameOrigin, clientKey } from "@/lib/security/request";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { randomToken } from "@/lib/security/crypto";
import { recordClick, recordPageView } from "@/services/analytics/tracking";

const SID_COOKIE = "fs_sid";

export async function handleTrack(req: Request, kind: "view" | "click") {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const limit = await rateLimit(`track:${await clientKey()}`, LIMITS.tracking.limit, LIMITS.tracking.window);
  if (!limit.allowed) return NextResponse.json({ ok: false }, { status: 429 });

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 1000) return NextResponse.json({ ok: false }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });

  const cookieHeader = req.headers.get("cookie") ?? "";
  const existing = /(?:^|;\s*)fs_sid=([A-Za-z0-9_-]{16,64})/.exec(cookieHeader)?.[1];
  const sessionId = existing ?? randomToken(16);
  const input = {
    dealId: parsed.data.dealId,
    sessionId,
    source: parsed.data.source ?? null,
    referrer: req.headers.get("referer"),
    userAgent: req.headers.get("user-agent"),
    selfHost: req.headers.get("x-forwarded-host") || req.headers.get("host"),
  };
  const recorded = kind === "view" ? await recordPageView(input) : await recordClick(input);
  const res = NextResponse.json({ ok: true, recorded });
  if (!existing) {
    res.cookies.set(SID_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: requestIsHttps(req),
      path: "/",
      maxAge: 30 * 86400,
    });
  }
  return res;
}
