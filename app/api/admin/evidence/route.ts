import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { isLocalDatabaseHost } from "@/lib/db/client";
import {
  getEvidentiaryStats,
  getCandidateQueue,
  getProvisionalPublishedEvents,
  approveCandidate,
  mergeCandidate,
  rejectCandidate,
  verifyEvent,
  ingestSampleCandidateStream,
} from "@/lib/evidence-service";
import { getAuditTrail } from "@/lib/ingestion/audit";

const AdminReviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    candidateId: z.string().min(1, "candidateId is required"),
  }),
  z.object({
    action: z.literal("merge"),
    candidateId: z.string().min(1, "candidateId is required"),
    targetEventId: z.string().min(1, "targetEventId is required for merge"),
  }),
  z.object({
    action: z.literal("reject"),
    candidateId: z.string().min(1, "candidateId is required"),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("verify_event"),
    eventId: z.string().trim().min(1, "eventId is required"),
  }),
  z.object({
    action: z.literal("ingest_sample"),
  }),
]);

function timingSafeCompare(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    // Constant-time dummy comparison to prevent length timing leaks
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifySignedActor(token: string, secret: string): string | null {
  const colonIdx = token.lastIndexOf(":");
  if (colonIdx === -1) return null;
  const actor = token.slice(0, colonIdx);
  const signature = token.slice(colonIdx + 1);
  if (!actor || !signature || !/^[0-9a-f]{64}$/i.test(signature)) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(actor).digest("hex");
  if (timingSafeCompare(signature.toLowerCase(), expectedSig)) {
    return /^[\p{L}\p{N} ._'’-]{3,60}$/u.test(actor) ? actor : null;
  }
  return null;
}

function deriveVerifiedActor(req: Request, token: string, sessionSecret?: string): string {
  if (sessionSecret) {
    // 1. Check if the authenticated token is signed (username:hmacSignature)
    if (token) {
      const signedActor = verifySignedActor(token, sessionSecret);
      if (signedActor) return signedActor;
    }

    // 2. Check for HMAC signed editor header
    const customActor = req.headers.get("x-editor-user");
    const actorSig = req.headers.get("x-editor-signature");
    if (customActor && actorSig && /^[0-9a-f]{64}$/i.test(actorSig)) {
      const expectedSig = crypto.createHmac("sha256", sessionSecret).update(customActor).digest("hex");
      if (timingSafeCompare(actorSig.toLowerCase(), expectedSig) && /^[\p{L}\p{N} ._'’-]{3,60}$/u.test(customActor)) {
        return customActor;
      }
    }
  }

  return process.env.ADMIN_ACTOR || "Authenticated Senior Editor";
}

function requiresAdminAuthentication(sessionSecret?: string): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (process.env.VERCEL || process.env.VERCEL_ENV) return true;
  if (sessionSecret) return true;
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return Boolean(dbUrl && !isLocalDatabaseHost(dbUrl));
}

function verifySameOriginCookiePost(req: Request): boolean {
  const secFetchSite = (req.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }
  let expectedOrigin = "";
  try {
    expectedOrigin = new URL(req.url).origin;
  } catch {
    return false;
  }
  const originHeader = req.headers.get("origin");
  if (originHeader) {
    try {
      return new URL(originHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  const refererHeader = req.headers.get("referer");
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

function authenticateAdminRequest(req: Request): {
  isAuthorized: boolean;
  editorActor: string;
  authMethod: "bearer" | "cookie" | "dev-bypass" | "none";
} {
  const authHeader = req.headers.get("authorization");
  const sessionSecret = process.env.SESSION_SECRET;

  let bearerToken = "";
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) {
      bearerToken = match[1].trim();
    }
  }
  let cookieToken = "";
  const cookieHeader = req.headers.get("cookie") || "";
  const matchCookie = cookieHeader.match(/(?:^|;\s*)admin_session=([^;]+)/);
  if (matchCookie) {
    try {
      cookieToken = decodeURIComponent(matchCookie[1].trim());
    } catch {
      cookieToken = "";
    }
  }

  let token = bearerToken || cookieToken;
  let authMethod: "bearer" | "cookie" | "dev-bypass" | "none" = bearerToken
    ? "bearer"
    : cookieToken
      ? "cookie"
      : "none";

  // Fail closed in production, hosted/preview runtimes (Vercel), whenever SESSION_SECRET is set, or whenever connected to a remote live database
  if (requiresAdminAuthentication(sessionSecret)) {
    if (!sessionSecret) {
      return { isAuthorized: false, editorActor: "Unauthorized: Admin access not configured", authMethod: "none" };
    }

    const isTokenValid = (candidate: string) =>
      Boolean(candidate && (timingSafeCompare(candidate, sessionSecret) || verifySignedActor(candidate, sessionSecret)));

    if (bearerToken && isTokenValid(bearerToken)) {
      token = bearerToken;
      authMethod = "bearer";
    } else if (cookieToken && isTokenValid(cookieToken)) {
      // Match middleware.ts parity: a valid admin_session cookie still authorizes when a stale Bearer header is present
      token = cookieToken;
      authMethod = "cookie";
    } else {
      return { isAuthorized: false, editorActor: "Unauthorized", authMethod: "none" };
    }
  } else if (authMethod === "none") {
    authMethod = "dev-bypass";
  }

  const editorActor = deriveVerifiedActor(req, token, sessionSecret);
  return { isAuthorized: true, editorActor, authMethod };
}

import type { ApiErrorResponse } from "@/lib/rewind";

export async function GET(req: Request) {
  try {
    const auth = authenticateAdminRequest(req);
    if (!auth.isAuthorized) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Unauthorized: Valid admin credentials required for evidence data",
        code: "UNAUTHORIZED",
      };
      return NextResponse.json(errorBody, { status: 401 });
    }

    const url = new URL(req.url);
    const rawPage = url.searchParams.get("provisionalPage");
    const rawPageSize = url.searchParams.get("provisionalPageSize");
    if (rawPage !== null && !/^[1-9]\d*$/.test(rawPage.trim())) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Invalid provisionalPage parameter: expected a positive integer",
        code: "VALIDATION_ERROR",
      };
      return NextResponse.json(errorBody, { status: 400 });
    }
    if (rawPageSize !== null && !/^[1-9]\d*$/.test(rawPageSize.trim())) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Invalid provisionalPageSize parameter: expected a positive integer",
        code: "VALIDATION_ERROR",
      };
      return NextResponse.json(errorBody, { status: 400 });
    }
    const parsedPage = rawPage !== null ? Number(rawPage.trim()) : 1;
    const parsedPageSize = rawPageSize !== null ? Number(rawPageSize.trim()) : 50;
    if (!Number.isSafeInteger(parsedPage) || !Number.isSafeInteger(parsedPageSize)) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Invalid pagination parameter: integer exceeds safe bounds",
        code: "VALIDATION_ERROR",
      };
      return NextResponse.json(errorBody, { status: 400 });
    }
    const provisionalPage = parsedPage;
    const provisionalPageSize = parsedPageSize;
    const provisionalQuery = url.searchParams.get("provisionalQuery") || "";

    const stats = await getEvidentiaryStats();
    const queue = await getCandidateQueue();
    const audit = await getAuditTrail();
    const provisionalPageResult = await getProvisionalPublishedEvents({
      page: Number.isFinite(provisionalPage) && provisionalPage > 0 ? provisionalPage : 1,
      pageSize: Number.isFinite(provisionalPageSize) && provisionalPageSize > 0 ? provisionalPageSize : 50,
      query: provisionalQuery,
    });

    return NextResponse.json(
      {
        stats,
        queue,
        audit,
        provisionalEvents: provisionalPageResult.items,
        provisionalPagination: {
          totalCount: provisionalPageResult.totalCount,
          page: provisionalPageResult.page,
          pageSize: provisionalPageResult.pageSize,
          totalPages: provisionalPageResult.totalPages,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: unknown) {
    console.error("[admin/evidence GET] Internal error:", err);
    const errorBody: ApiErrorResponse = {
      success: false,
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
    };
    return NextResponse.json(errorBody, {
      status: 500,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }
}

export async function POST(req: Request) {
  const noStoreHeaders = { "Cache-Control": "no-store, max-age=0" };
  try {
    const auth = authenticateAdminRequest(req);
    if (!auth.isAuthorized) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Unauthorized: Valid admin credentials required for review actions",
        code: "UNAUTHORIZED",
      };
      return NextResponse.json(errorBody, { status: 401, headers: noStoreHeaders });
    }

    if ((auth.authMethod === "cookie" || auth.authMethod === "dev-bypass") && !verifySameOriginCookiePost(req)) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Forbidden: Cross-origin review request rejected",
        code: "FORBIDDEN",
      };
      return NextResponse.json(errorBody, { status: 403, headers: noStoreHeaders });
    }

    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.includes("application/json")) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Unsupported Content-Type: expected application/json",
        code: "BAD_REQUEST",
      };
      return NextResponse.json(errorBody, { status: 400, headers: noStoreHeaders });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Malformed JSON request body",
        code: "BAD_REQUEST",
      };
      return NextResponse.json(errorBody, { status: 400, headers: noStoreHeaders });
    }
    const parsed = AdminReviewActionSchema.safeParse(body);
    if (!parsed.success) {
      const errorBody: ApiErrorResponse = {
        success: false,
        error: "Invalid request payload",
        code: "BAD_REQUEST",
        details: parsed.error.format(),
      };
      return NextResponse.json(errorBody, { status: 400, headers: noStoreHeaders });
    }

    const data = parsed.data;
    const editorActor = auth.editorActor;

    if (data.action === "approve") {
      const res = await approveCandidate(data.candidateId, editorActor);
      return NextResponse.json(res, { status: res.success ? 200 : 400, headers: noStoreHeaders });
    }

    if (data.action === "merge") {
      const res = await mergeCandidate(data.candidateId, data.targetEventId, editorActor);
      return NextResponse.json(res, { status: res.success ? 200 : 400, headers: noStoreHeaders });
    }

    if (data.action === "reject") {
      const res = await rejectCandidate(data.candidateId, data.reason || "Editorial rejection", editorActor);
      return NextResponse.json(res, { status: res.success ? 200 : 400, headers: noStoreHeaders });
    }

    if (data.action === "verify_event") {
      const res = await verifyEvent(data.eventId, editorActor);
      if (!res.success) {
        if (res.isInternalError) {
          const errorBody: ApiErrorResponse = {
            success: false,
            error: "Internal Server Error",
            code: "INTERNAL_SERVER_ERROR",
          };
          return NextResponse.json(errorBody, { status: 500, headers: noStoreHeaders });
        }
        return NextResponse.json(res, { status: 400, headers: noStoreHeaders });
      }
      return NextResponse.json(res, { status: 200, headers: noStoreHeaders });
    }

    if (data.action === "ingest_sample") {
      const res = await ingestSampleCandidateStream(editorActor);
      return NextResponse.json(res, { status: res.success ? 200 : 400, headers: noStoreHeaders });
    }

    const errorBody: ApiErrorResponse = {
      success: false,
      error: "Invalid action",
      code: "BAD_ACTION",
    };
    return NextResponse.json(errorBody, { status: 400, headers: noStoreHeaders });
  } catch (err: unknown) {
    console.error("[admin/evidence POST] Internal error:", err);
    const errorBody: ApiErrorResponse = {
      success: false,
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
    };
    return NextResponse.json(errorBody, { status: 500, headers: noStoreHeaders });
  }
}

