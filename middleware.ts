import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function timingSafeCompare(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBuf = enc.encode(a);
  const bBuf = enc.encode(b);

  // Compare across maximum length in constant time to prevent length timing leaks
  const maxLen = Math.max(aBuf.byteLength, bBuf.byteLength);
  let diff = aBuf.byteLength ^ bBuf.byteLength;

  for (let i = 0; i < maxLen; i++) {
    const aByte = i < aBuf.byteLength ? aBuf[i] : 0;
    const bByte = i < bBuf.byteLength ? bBuf[i] : 0;
    diff |= aByte ^ bByte;
  }

  return diff === 0;
}

function isLocalDatabaseUrl(connStr?: string): boolean {
  if (!connStr) return false;
  try {
    const url = new URL(connStr);
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

async function verifySignedActorToken(token: string, secret: string): Promise<boolean> {
  const colonIdx = token.lastIndexOf(":");
  if (colonIdx === -1) return false;
  const actor = token.slice(0, colonIdx);
  const signature = token.slice(colonIdx + 1);
  if (
    !actor ||
    !signature ||
    !/^[0-9a-f]{64}$/i.test(signature) ||
    !/^[\p{L}\p{N} ._'’-]{3,60}$/u.test(actor)
  ) {
    return false;
  }
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(actor));
    const expectedHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return timingSafeCompare(signature.toLowerCase(), expectedHex);
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const requiresAuth =
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.SESSION_SECRET) ||
    Boolean(dbUrl && !isLocalDatabaseUrl(dbUrl));

  // Protect /admin routes in production, hosted runtimes, remote databases, or whenever SESSION_SECRET is set
  if (pathname.startsWith("/admin") && requiresAuth) {
    const secret = process.env.SESSION_SECRET;
    if (!secret) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth_notice", "admin_not_configured");
      return NextResponse.redirect(url);
    }

    const adminCookie = request.cookies.get("admin_session")?.value || "";
    const authHeader = request.headers.get("authorization") || "";
    const tokenFromHeader = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";

    const isCookieValid = adminCookie
      ? timingSafeCompare(adminCookie, secret) || (await verifySignedActorToken(adminCookie, secret))
      : false;
    const isHeaderValid = tokenFromHeader
      ? timingSafeCompare(tokenFromHeader, secret) || (await verifySignedActorToken(tokenFromHeader, secret))
      : false;

    if (!isCookieValid && !isHeaderValid) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("auth_notice", "admin_required");
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
