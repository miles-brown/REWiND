"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Eye,
  FileCheck,
  GitMerge,
  MapPin,
  Play,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { z } from "zod";

interface CandidateItem {
  id: string;
  fingerprint: string;
  suggestedTitle: string;
  suggestedDate: string;
  suggestedPlace: string | null;
  suggestedParticipants: string | null;
  primarySourceTier: string;
  assignedLane: string;
  duplicateMatchId: string | null;
  duplicateSimilarity: number | null;
  status: string;
  rejectionReason?: string | null;
  rawExtraction: string;
  createdAt?: string | Date;
}

interface AuditItem {
  id: number;
  eventId: string | null;
  candidateId: string | null;
  action: string;
  ruleId: string | null;
  details: string;
  recordedAt: string;
}

interface ProvisionalEventItem {
  id: string;
  slug: string;
  title: string;
  startDate: string;
  verificationStatus: string;
  publicationLane: string;
  updatedAt: string | Date;
}

interface Stats {
  publishedEventsCount: number;
  verifiedClaimsCount: number;
  primarySourcesCount: number;
  pendingReviewCount: number;
  autoPublishedCount: number;
  duplicateCandidatesCount?: number;
  totalCandidatesCount?: number;
}

const TIER_LABELS: Record<string, string> = {
  "tier-a": "TIER A: PRIMARY ARCHIVAL",
  "tier-b": "TIER B: CONTEMPORARY PRESS WIRE",
  "tier-c": "TIER C: RETROSPECTIVE SCHOLARLY",
};

const ClaimItemSchema = z.object({
  subjectMention: z.string(),
  statement: z.string(),
  claimType: z.string().optional(),
  claimedTime: z.string().optional(),
  claimedVenue: z.string().optional(),
  supportingExcerpt: z.string().optional(),
});

const ParticipantItemSchema = z.object({
  name: z.string(),
  role: z.string().optional(),
  confidence: z.number().optional(),
});

const CandidatePayloadSchema = z.object({
  summary: z.string().optional(),
  eventType: z.string().optional(),
  venue: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  sourceId: z.string().optional(),
  sourceTitle: z.string().optional(),
  sourcePublisher: z.string().optional(),
  sourceTier: z.string().optional(),
  claims: z.array(ClaimItemSchema).optional(),
  participants: z.array(ParticipantItemSchema).optional(),
});

type ParsedCandidateExtraction = z.infer<typeof CandidatePayloadSchema>;

const auditDateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

function formatAuditDetailsPreview(action: string, parsed: Record<string, unknown>): string {
  if (action === "reviewed-approved" && parsed.approvedBy) {
    return `Approved by ${parsed.approvedBy}${parsed.publishedEventId ? ` · Event: ${parsed.publishedEventId}` : ""}`;
  }
  if (action === "reviewed-rejected" && parsed.rejectedBy) {
    return `Rejected by ${parsed.rejectedBy}${parsed.reason ? ` · Reason: ${parsed.reason}` : ""}`;
  }
  if (action === "merged" && parsed.targetEventId) {
    return `Merged into ${parsed.targetEventId}${parsed.claimsAddedCount ? ` (${parsed.claimsAddedCount} claims added)` : ""}`;
  }
  if (action === "discovered" && parsed.trigger) {
    return `Ingested via ${parsed.trigger}${parsed.injectedBy ? ` (${parsed.injectedBy})` : ""}`;
  }
  const entries = Object.entries(parsed).slice(0, 2);
  if (entries.length === 0) return "No extra telemetry metadata";
  return entries.map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ");
}

function parseCandidateExtraction(raw: string): ParsedCandidateExtraction {
  try {
    const json = JSON.parse(raw);
    const parsed = CandidatePayloadSchema.safeParse(json);
    if (parsed.success) {
      return parsed.data;
    }
    const rawClaims = Array.isArray(json?.claims) ? (json.claims as unknown[]) : [];
    const safeClaims: z.infer<typeof ClaimItemSchema>[] = [];
    for (const c of rawClaims) {
      const parsedClaim = ClaimItemSchema.safeParse(c);
      if (parsedClaim.success) {
        safeClaims.push(parsedClaim.data);
      } else if (
        typeof c === "object" &&
        c !== null &&
        typeof (c as Record<string, unknown>).statement === "string" &&
        typeof (c as Record<string, unknown>).subjectMention === "string"
      ) {
        const rawRec = c as Record<string, unknown>;
        safeClaims.push({
          subjectMention: String(rawRec.subjectMention),
          statement: String(rawRec.statement),
          claimType: typeof rawRec.claimType === "string" ? rawRec.claimType : undefined,
          claimedTime: typeof rawRec.claimedTime === "string" ? rawRec.claimedTime : undefined,
          claimedVenue: typeof rawRec.claimedVenue === "string" ? rawRec.claimedVenue : undefined,
          supportingExcerpt: typeof rawRec.supportingExcerpt === "string" ? rawRec.supportingExcerpt : undefined,
        });
      }
    }

    const rawParticipants = Array.isArray(json?.participants) ? (json.participants as unknown[]) : [];
    const safeParticipants: z.infer<typeof ParticipantItemSchema>[] = [];
    for (const p of rawParticipants) {
      const parsedParticipant = ParticipantItemSchema.safeParse(p);
      if (parsedParticipant.success) {
        safeParticipants.push(parsedParticipant.data);
      } else if (
        typeof p === "object" &&
        p !== null &&
        typeof (p as Record<string, unknown>).name === "string"
      ) {
        const rawRec = p as Record<string, unknown>;
        safeParticipants.push({
          name: String(rawRec.name),
          role: typeof rawRec.role === "string" ? rawRec.role : undefined,
          confidence: typeof rawRec.confidence === "number" ? rawRec.confidence : undefined,
        });
      }
    }

    return {
      summary: typeof json?.summary === "string" ? json.summary : undefined,
      eventType: typeof json?.eventType === "string" ? json.eventType : undefined,
      venue: typeof json?.venue === "string" ? json.venue : undefined,
      city: typeof json?.city === "string" ? json.city : undefined,
      country: typeof json?.country === "string" ? json.country : undefined,
      sourceId: typeof json?.sourceId === "string" ? json.sourceId : undefined,
      sourceTitle: typeof json?.sourceTitle === "string" ? json.sourceTitle : undefined,
      sourcePublisher: typeof json?.sourcePublisher === "string" ? json.sourcePublisher : undefined,
      sourceTier: typeof json?.sourceTier === "string" ? json.sourceTier : undefined,
      claims: safeClaims,
      participants: safeParticipants,
    };
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("Failed to parse candidate extraction payload:", err);
    }
    return {
      claims: [],
      participants: [],
    };
  }
}

export default function EvidenceControlConsole() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [queue, setQueue] = useState<CandidateItem[]>([]);
  const [audit, setAudit] = useState<AuditItem[]>([]);
  const [provisionalEvents, setProvisionalEvents] = useState<ProvisionalEventItem[]>([]);
  const [activeTab, setActiveTab] = useState<"queue" | "duplicates" | "provisional" | "audit" | "standards">("queue");
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusEventLink, setStatusEventLink] = useState<{ id: string; label: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittingCandidateId, setSubmittingCandidateId] = useState<string | null>(null);
  const [verifyingEventIds, setVerifyingEventIds] = useState<Record<string, boolean>>({});
  const [provisionalPage, setProvisionalPage] = useState(1);
  const [provisionalQuery, setProvisionalQuery] = useState("");
  const [provisionalPagination, setProvisionalPagination] = useState<{
    totalCount: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }>({ totalCount: 0, page: 1, pageSize: 50, totalPages: 1 });
  const [isIngestingSample, setIsIngestingSample] = useState(false);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleBannerDismiss = useCallback((ms = 8000) => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
      setStatusEventLink(null);
      bannerTimerRef.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const [searchQuery, setSearchQuery] = useState("");
  const [laneFilter, setLaneFilter] = useState<"all" | "auto-publish" | "provisional" | "human-review">("all");
  const [tierFilter, setTierFilter] = useState<"all" | "tier-a" | "tier-b" | "tier-c">("all");
  const [sortBy, setSortBy] = useState<"newest" | "date-asc" | "date-desc" | "similarity">("newest");

  const [inspectCandidate, setInspectCandidate] = useState<CandidateItem | null>(null);
  const [inspectAudit, setInspectAudit] = useState<AuditItem | null>(null);
  const [rejectingCandidate, setRejectingCandidate] = useState<CandidateItem | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [copiedPayload, setCopiedPayload] = useState(false);

  const activeModal = inspectCandidate || inspectAudit || rejectingCandidate;
  const lastActiveElementRef = useRef<HTMLElement | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const latestFetchIdRef = useRef(0);

  const closeRejectionModal = useCallback(() => {
    setRejectingCandidate(null);
    setRejectionReasonInput("");
  }, []);

  const fetchConsoleData = useCallback(async (opts?: { page?: number; query?: string }) => {
    const fetchId = ++latestFetchIdRef.current;
    setLoading(true);
    setErrorMessage(null);
    const targetPage = opts?.page ?? provisionalPage;
    const targetQuery = opts?.query ?? provisionalQuery;
    try {
      const qs = new URLSearchParams({
        provisionalPage: String(targetPage),
        provisionalPageSize: "50",
        ...(targetQuery.trim() ? { provisionalQuery: targetQuery.trim() } : {}),
      });
      const res = await fetch(`/api/admin/evidence?${qs.toString()}`);
      if (fetchId !== latestFetchIdRef.current) return;
      if (!res.ok) {
        if (res.status === 401) {
          setErrorMessage("Unauthorized: Admin credentials required to access the evidentiary review console.");
        } else {
          setErrorMessage(`Failed to fetch console data (HTTP ${res.status}). Please check API connectivity.`);
        }
        return;
      }
      const data = await res.json();
      if (fetchId !== latestFetchIdRef.current) return;
      setStats(data.stats);
      setQueue(data.queue || []);
      setAudit(data.audit || []);
      setProvisionalEvents(data.provisionalEvents || []);
      if (data.provisionalPagination) {
        setProvisionalPagination(data.provisionalPagination);
        if (typeof data.provisionalPagination.page === "number") {
          setProvisionalPage(data.provisionalPagination.page);
        }
      }
    } catch (err) {
      if (fetchId !== latestFetchIdRef.current) return;
      console.error("Failed to fetch evidence console data:", err);
      setErrorMessage("Network error: Unable to connect to evidentiary engine API.");
    } finally {
      if (fetchId === latestFetchIdRef.current) {
        setLoading(false);
      }
    }
  }, [provisionalPage, provisionalQuery]);

  useEffect(() => {
    let ignore = false;
    const fetchId = ++latestFetchIdRef.current;
    async function loadInitial() {
      try {
        const res = await fetch("/api/admin/evidence?provisionalPage=1&provisionalPageSize=50");
        if (ignore || fetchId !== latestFetchIdRef.current) return;
        if (!res.ok) {
          setErrorMessage(`Failed to fetch initial evidence data (HTTP ${res.status}).`);
          setLoading(false);
          return;
        }
        const data = await res.json();
        if (ignore || fetchId !== latestFetchIdRef.current) return;
        setStats(data.stats);
        setQueue(data.queue || []);
        setAudit(data.audit || []);
        setProvisionalEvents(data.provisionalEvents || []);
        if (data.provisionalPagination) {
          setProvisionalPagination(data.provisionalPagination);
          if (typeof data.provisionalPagination.page === "number") {
            setProvisionalPage(data.provisionalPagination.page);
          }
        }
        setLoading(false);
      } catch (err) {
        console.error("Failed to fetch initial evidence data:", err);
        if (!ignore && fetchId === latestFetchIdRef.current) {
          setErrorMessage("Network error: Unable to connect to evidentiary engine API.");
          setLoading(false);
        }
      }
    }
    loadInitial();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (activeModal) {
      lastActiveElementRef.current = document.activeElement as HTMLElement;
      const timer = setTimeout(() => {
        if (modalContainerRef.current) {
          const focusable = modalContainerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          );
          if (focusable.length > 0) {
            focusable[0].focus();
          } else {
            modalContainerRef.current.focus();
          }
        }
      }, 50);
      return () => clearTimeout(timer);
    } else if (lastActiveElementRef.current) {
      lastActiveElementRef.current.focus();
      lastActiveElementRef.current = null;
    }
  }, [activeModal]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!activeModal) return;
      if (e.key === "Escape") {
        setInspectCandidate(null);
        setInspectAudit(null);
        closeRejectionModal();
        return;
      }
      if (e.key === "Tab" && modalContainerRef.current) {
        const focusable = Array.from(
          modalContainerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeModal, closeRejectionModal]);

  async function handleAction(
    action: "approve" | "merge" | "reject",
    candidateId: string,
    targetEventId?: string,
    customReason?: string
  ) {
    setSubmittingCandidateId(candidateId);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/admin/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          candidateId,
          targetEventId,
          reason: customReason || "Editorial review sign-off",
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const statusDetail =
          data.verificationStatus === "provisional"
            ? data.promotionSkippedReason === "candidate-target-mismatch"
              ? " (provisional — candidate did not match target event identity)"
              : data.verificationReason === "missing-verified-fetch"
                ? " (provisional — awaiting verified locator fetch)"
                : " (provisional)"
            : data.verificationStatus === "verified"
              ? " (verified)"
              : "";
        const publishedId = data.eventId || data.targetEventId || null;
        const publishedSlug = data.eventSlug || publishedId;
        const eventNote = publishedId ? ` [Event ID: ${publishedId}]` : "";
        const actionLabel = action === "approve" ? "approved & published" : action === "merge" ? "merged into canonical record" : "rejected";
        setStatusMessage(`Candidate record ${candidateId} successfully ${actionLabel}${eventNote}${statusDetail}.`);
        setStatusEventLink(publishedSlug ? { id: publishedSlug, label: `/event/${publishedSlug}` } : null);
        closeRejectionModal();
        fetchConsoleData();
        scheduleBannerDismiss(8000);
      } else {
        setErrorMessage(`Action failed: ${data.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error("Action error:", err);
      setErrorMessage("Network error: Unable to submit review decision.");
    } finally {
      setSubmittingCandidateId(null);
    }
  }

  async function handleVerifyProvisionalEvent(eventId: string, eventSlug?: string) {
    setVerifyingEventIds((prev) => ({ ...prev, [eventId]: true }));
    setErrorMessage(null);
    try {
      const res = await fetch("/api/admin/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_event", eventId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const targetSlug = data.eventSlug || eventSlug || eventId;
        setStatusMessage(
          data.alreadyVerified
            ? `Event ${eventId} was already verified.`
            : `Event ${eventId} certified as verified via primary fetch proof.`
        );
        setStatusEventLink({ id: targetSlug, label: `/event/${targetSlug}` });
        fetchConsoleData();
        scheduleBannerDismiss(8000);
      } else {
        setErrorMessage(`Recheck verification failed for ${eventId}: ${data.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error("Verify event error:", err);
      setErrorMessage("Network error: Unable to submit event verification check.");
    } finally {
      setVerifyingEventIds((prev) => {
        const next = { ...prev };
        delete next[eventId];
        return next;
      });
    }
  }

  async function handleIngestSampleStream() {
    setIsIngestingSample(true);
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setStatusMessage(null);
    setStatusEventLink(null);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/admin/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ingest_sample" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setStatusMessage("Autonomous Ingestion Stream: New candidate dossier generated and routed to review queue.");
        setStatusEventLink(null);
        fetchConsoleData();
        scheduleBannerDismiss(5000);
      } else {
        setErrorMessage(`Failed to ingest sample stream: ${data.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error("Ingestion error:", err);
      setErrorMessage("Network error while connecting to ingestion adapter.");
    } finally {
      setIsIngestingSample(false);
    }
  }

  async function handleCopyJson(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2000);
    } catch (err) {
      console.error("Failed to copy JSON payload:", err);
    }
  }

  const parsedExtractions = useMemo(() => {
    const map = new Map<string, ParsedCandidateExtraction>();
    for (const c of queue) {
      map.set(c.id, parseCandidateExtraction(c.rawExtraction));
    }
    return map;
  }, [queue]);

  const filteredQueue = useMemo(() => {
    return queue.filter((c) => {
      if (laneFilter !== "all" && c.assignedLane !== laneFilter) return false;
      if (tierFilter !== "all" && c.primarySourceTier !== tierFilter) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const parsed = parsedExtractions.get(c.id) || parseCandidateExtraction(c.rawExtraction);
        const matchTitle = c.suggestedTitle.toLowerCase().includes(query);
        const matchPlace = (c.suggestedPlace || "").toLowerCase().includes(query);
        const matchSummary = (parsed.summary || "").toLowerCase().includes(query);
        const matchClaims = (parsed.claims || []).some(
          (clm) => clm.statement.toLowerCase().includes(query) || clm.subjectMention.toLowerCase().includes(query)
        );
        const matchParticipants = (parsed.participants || []).some((p) => p.name.toLowerCase().includes(query));
        if (!matchTitle && !matchPlace && !matchSummary && !matchClaims && !matchParticipants) {
          return false;
        }
      }
      return true;
    });
  }, [queue, laneFilter, tierFilter, searchQuery, parsedExtractions]);

  const pendingItems = useMemo(() => {
    const list = filteredQueue.filter((c) => c.status === "pending" && (!c.duplicateSimilarity || c.duplicateSimilarity < 0.75));
    return list.sort((a, b) => {
      if (sortBy === "newest") {
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        return timeB - timeA;
      }
      if (sortBy === "date-asc") return a.suggestedDate.localeCompare(b.suggestedDate);
      if (sortBy === "date-desc") return b.suggestedDate.localeCompare(a.suggestedDate);
      return (b.duplicateSimilarity || 0) - (a.duplicateSimilarity || 0);
    });
  }, [filteredQueue, sortBy]);

  const duplicateItems = useMemo(() => {
    const list = filteredQueue.filter((c) => c.status === "pending" && Boolean(c.duplicateSimilarity && c.duplicateSimilarity >= 0.75));
    return list.sort((a, b) => (b.duplicateSimilarity || 0) - (a.duplicateSimilarity || 0));
  }, [filteredQueue]);

  const tabList = ["queue", "duplicates", "provisional", "audit", "standards"] as const;
  function handleTabKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    const currentIndex = tabList.indexOf(activeTab);
    if (currentIndex === -1) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextTab = tabList[(currentIndex + 1) % tabList.length];
      setActiveTab(nextTab);
      document.getElementById(`tab-${nextTab}`)?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevTab = tabList[(currentIndex - 1 + tabList.length) % tabList.length];
      setActiveTab(prevTab);
      document.getElementById(`tab-${prevTab}`)?.focus();
    }
  }

  return (
    <div className="evidence-engine-viewport">
      <div className="evidence-console-main">
        {/* INSTITUTIONAL COMMAND HEADER */}
        <header className="evidence-console-header">
          <div className="header-meta">
            <div className="forensic-pulse-badge">
              <span className="pulse-dot" aria-hidden="true" />
              <Database size={13} />
              <span>REWiND Autonomous Evidence Engine · Archival Ingestion Console</span>
            </div>
            <h1>Autonomous Evidence & Review Console</h1>
            <p>
              Continuous historical ingestion, atomic claim decomposition, semantic spacetime deduplication, and
              archival policy routing for the continuous open knowledge base.
            </p>

            <div className="telemetry-pill-strip">
              <span className="telemetry-pill active">
                <span className="pill-dot emerald" />
                <span>Ingestion Pipeline: Active</span>
              </span>
              <span className="telemetry-pill">
                <ShieldCheck size={12} className="pill-icon text-sky" />
                <span>Policy: Tier-1 Auto-Publish</span>
              </span>
              <span className="telemetry-pill">
                <GitMerge size={12} className="pill-icon text-amber" />
                <span>Deduplication: Spacetime Cosine &ge; 0.75</span>
              </span>
              <span className="telemetry-pill">
                <Clock size={12} className="pill-icon text-muted" />
                <span>Ledger: Cryptographically Monotonic</span>
              </span>
            </div>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="action-stream-btn"
              onClick={handleIngestSampleStream}
              disabled={isIngestingSample}
              title="Trigger autonomous sample ingestion pipeline"
            >
              <Sparkles size={14} className={isIngestingSample ? "animate-spin" : ""} />
              <span>{isIngestingSample ? "Ingesting Stream..." : "Ingest Sample Stream"}</span>
            </button>

            <button
              type="button"
              className="refresh-btn"
              onClick={() => void fetchConsoleData()}
              disabled={loading}
              title="Refresh Telemetry & Queues"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>

            <Link href="/methodology" className="methodology-link-btn" title="Inspect Archival Evidence Methodology">
              <BookOpen size={14} />
              <span>Methodology</span>
              <ExternalLink size={12} />
            </Link>
          </div>
        </header>

        {/* NOTIFICATION BANNERS */}
        {errorMessage && (
          <div className="status-banner error" role="alert" aria-live="assertive">
            <AlertCircle size={18} />
            <div className="banner-content">
              <b>Authentication / API Error:</b> {errorMessage}
            </div>
            <button type="button" onClick={() => setErrorMessage(null)} className="banner-close-btn" aria-label="Dismiss error">
              <X size={15} />
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="status-banner success" role="status" aria-live="polite">
            <CheckCircle2 size={18} />
            <div className="banner-content">
              <b>Operation Logged:</b> {statusMessage}
              {statusEventLink && (
                <>
                  {" "}
                  <Link href={statusEventLink.label} className="underline font-semibold">
                    Open Event ({statusEventLink.id})
                  </Link>
                </>
              )}
            </div>
            <button type="button" onClick={() => { setStatusMessage(null); setStatusEventLink(null); }} className="banner-close-btn" aria-label="Dismiss status">
              <X size={15} />
            </button>
          </div>
        )}

        {/* 6 EXECUTIVE TELEMETRY CARDS */}
        <section className="evidence-stats-grid" aria-label="Evidentiary Engine Real-Time Telemetry">
          <div className="stat-card">
            <div className="stat-icon published">
              <FileCheck size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.publishedEventsCount ?? 0}</span>
              <span className="stat-label">Published Events</span>
              <span className="stat-sub">100% verified spacetime anchor</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon verified">
              <ShieldCheck size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.verifiedClaimsCount ?? 0}</span>
              <span className="stat-label">Atomic Verified Claims</span>
              <span className="stat-sub">Presence, actions & statements</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon sources">
              <Scale size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.primarySourcesCount ?? 0}</span>
              <span className="stat-label">Primary Sources (Tier A/B)</span>
              <span className="stat-sub">Parliamentary & broadcast wire</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon auto">
              <Play size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.autoPublishedCount ?? 0}</span>
              <span className="stat-label">Auto-Published Records</span>
              <span className="stat-sub">Zero-touch Tier-1 policy lane</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon review">
              <AlertCircle size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.pendingReviewCount ?? 0}</span>
              <span className="stat-label">Pending Editorial Review</span>
              <span className="stat-sub">Requires senior archival sign-off</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon merge">
              <GitMerge size={20} />
            </div>
            <div className="stat-content">
              <span className="stat-num">{stats?.duplicateCandidatesCount ?? duplicateItems.length}</span>
              <span className="stat-label">Duplicate Merges</span>
              <span className="stat-sub">Spacetime collision candidate</span>
            </div>
          </div>
        </section>

        {/* SEARCH, FILTER & SORT CONTROL STRIP */}
        <section className="console-control-strip" aria-label="Review Queue Query Controls">
          <div className="search-input-box">
            <Search size={15} className="search-box-icon" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidate titles, extracted claims, actors, or locations..."
              className="forensic-search-input"
              aria-label="Filter evidence candidates"
            />
            {searchQuery && (
              <button
                type="button"
                className="clear-search-btn"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search input"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="filter-controls-group">
            <div className="filter-select-wrap">
              <label htmlFor="lane-filter-select">Policy Lane:</label>
              <select
                id="lane-filter-select"
                value={laneFilter}
                onChange={(e) => setLaneFilter(e.target.value as typeof laneFilter)}
                className="forensic-select"
              >
                <option value="all">All Policy Lanes</option>
                <option value="auto-publish">Auto-Publish (Tier 1 Primary)</option>
                <option value="provisional">Provisional (Contemporary)</option>
                <option value="human-review">Human Review (Scrutiny)</option>
              </select>
            </div>

            <div className="filter-select-wrap">
              <label htmlFor="tier-filter-select">Evidence Tier:</label>
              <select
                id="tier-filter-select"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value as typeof tierFilter)}
                className="forensic-select"
              >
                <option value="all">All Source Tiers</option>
                <option value="tier-a">Tier A: Primary Official Record</option>
                <option value="tier-b">Tier B: Contemporary Press Wire</option>
                <option value="tier-c">Tier C: Retrospective Scholarly</option>
              </select>
            </div>

            <div className="filter-select-wrap">
              <label htmlFor="sort-select">Sort By:</label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="forensic-select"
              >
                <option value="newest">Ingested Date (Newest First)</option>
                <option value="date-asc">Historical Date (Chronological)</option>
                <option value="date-desc">Historical Date (Reverse Chron)</option>
                <option value="similarity">Duplicate Similarity (Highest)</option>
              </select>
            </div>
          </div>
        </section>

        {/* WORKSPACE NAVIGATION TABS */}
        <nav className="console-tabs-nav" aria-label="Evidence Console Workspaces" role="tablist" onKeyDown={handleTabKeyDown}>
          <button
            type="button"
            role="tab"
            id="tab-queue"
            tabIndex={activeTab === "queue" ? 0 : -1}
            aria-selected={activeTab === "queue"}
            aria-controls="tabpanel-queue"
            className={`console-tab-btn ${activeTab === "queue" ? "active" : ""}`}
            onClick={() => setActiveTab("queue")}
          >
            <Clock size={15} />
            <span>Pending Review Queue</span>
            <span className="tab-pill">{pendingItems.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-duplicates"
            tabIndex={activeTab === "duplicates" ? 0 : -1}
            aria-selected={activeTab === "duplicates"}
            aria-controls="tabpanel-duplicates"
            className={`console-tab-btn ${activeTab === "duplicates" ? "active" : ""}`}
            onClick={() => setActiveTab("duplicates")}
          >
            <GitMerge size={15} />
            <span>Duplicate & Merge Detection</span>
            <span className="tab-pill warning">{duplicateItems.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-provisional"
            tabIndex={activeTab === "provisional" ? 0 : -1}
            aria-selected={activeTab === "provisional"}
            aria-controls="tabpanel-provisional"
            className={`console-tab-btn ${activeTab === "provisional" ? "active" : ""}`}
            onClick={() => setActiveTab("provisional")}
          >
            <AlertTriangle size={15} />
            <span>Provisional Events</span>
            <span className="tab-pill warning">{provisionalPagination.totalCount || provisionalEvents.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-audit"
            tabIndex={activeTab === "audit" ? 0 : -1}
            aria-selected={activeTab === "audit"}
            aria-controls="tabpanel-audit"
            className={`console-tab-btn ${activeTab === "audit" ? "active" : ""}`}
            onClick={() => setActiveTab("audit")}
          >
            <ShieldAlert size={15} />
            <span>Immutable Provenance Ledger</span>
            <span className="tab-pill">{audit.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-standards"
            tabIndex={activeTab === "standards" ? 0 : -1}
            aria-selected={activeTab === "standards"}
            aria-controls="tabpanel-standards"
            className={`console-tab-btn ${activeTab === "standards" ? "active" : ""}`}
            onClick={() => setActiveTab("standards")}
          >
            <BookOpen size={15} />
            <span>Forensic Standards & Pipeline</span>
          </button>
        </nav>

        {/* LOADING INDICATOR */}
        {loading && (
          <div className="console-loading-bar" role="status" aria-live="polite">
            <RefreshCw size={18} className="animate-spin" />
            <span>Connecting to live SQLite & Postgres relational store...</span>
          </div>
        )}

        {/* TAB 1: PENDING REVIEW QUEUE */}
        {activeTab === "queue" && (
          <section id="tabpanel-queue" role="tabpanel" aria-labelledby="tab-queue" className="console-tab-stage">
            {pendingItems.length === 0 ? (
              <div className="empty-queue-card">
                <FileCheck size={48} className="empty-state-icon" />
                <h3>Queue Clear · Zero Candidates Pending Review</h3>
                <p>
                  All ingested candidate events have been audited and resolved according to REWiND forensic archival
                  standards. You can stream sample ingestion records or trigger an automated crawl.
                </p>
                <div className="empty-actions">
                  <button type="button" className="action-stream-btn" onClick={handleIngestSampleStream} disabled={isIngestingSample}>
                    <Sparkles size={14} />
                    <span>Load Sample Ingestion Stream</span>
                  </button>
                  <button type="button" className="refresh-btn" onClick={() => void fetchConsoleData()}>
                    <RefreshCw size={14} />
                    <span>Recheck Ingestion Stream</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="candidate-card-list">
                {pendingItems.map((c: CandidateItem) => {
                  const parsed = parsedExtractions.get(c.id) || parseCandidateExtraction(c.rawExtraction);
                  const isAutoPublish = c.assignedLane === "auto-publish";
                  const isProvisional = c.assignedLane === "provisional";

                  return (
                    <article key={c.id} className="candidate-dossier-card">
                      {/* DOSSIER HEADER */}
                      <div className="dossier-header">
                        <div className="dossier-meta-chips">
                          <span className={`lane-badge ${c.assignedLane}`}>
                            {isAutoPublish && <CheckCircle2 size={11} />}
                            {isProvisional && <AlertTriangle size={11} />}
                            {!isAutoPublish && !isProvisional && <AlertCircle size={11} />}
                            <span>{c.assignedLane.replace("-", " ").toUpperCase()} LANE</span>
                          </span>

                          <span className={`tier-badge ${c.primarySourceTier}`}>
                            <Scale size={11} />
                            <span>{TIER_LABELS[c.primarySourceTier.toLowerCase()] || `${c.primarySourceTier.toUpperCase()}: ARCHIVAL RECORD`}</span>
                          </span>

                          <span className="precision-badge">
                            <Calendar size={11} />
                            <time dateTime={c.suggestedDate}>{c.suggestedDate}</time> · EXACT DAY
                          </span>

                          <span className="fingerprint-badge" title={`Cryptographic Fingerprint: ${c.fingerprint}`}>
                            FP: <code>{c.fingerprint.slice(0, 14)}...</code>
                          </span>
                        </div>

                        <div className="dossier-id-tag">
                          <code>{c.id}</code>
                        </div>
                      </div>

                      {/* DOSSIER TITLE & SUMMARY */}
                      <div className="dossier-headline-block">
                        <h2>{c.suggestedTitle}</h2>
                        <p className="dossier-summary">{parsed.summary || "No extraction summary provided."}</p>
                      </div>

                      {/* FORENSIC RESOLUTION VITALS */}
                      <div className="dossier-vitals-grid">
                        <div className="vital-item">
                          <MapPin size={14} className="vital-icon text-amber" />
                          <div className="vital-text">
                            <span className="vital-label">Geospatial Resolution</span>
                            <span className="vital-val">
                              {c.suggestedPlace || parsed.venue || "Unspecified Coordinates"}
                              {parsed.venue ? (
                                <small className="vital-sub"> · Precision: Venue Specific</small>
                              ) : c.suggestedPlace ? (
                                <small className="vital-sub"> · Precision: Locality Centroid</small>
                              ) : null}
                            </span>
                          </div>
                        </div>

                        <div className="vital-item">
                          <UserCheck size={14} className="vital-icon text-sky" />
                          <div className="vital-text">
                            <span className="vital-label">Entity Resolution</span>
                            <div className="entity-chips-row">
                              {Array.isArray(parsed.participants) && parsed.participants.length > 0 ? (
                                parsed.participants.map((p, pIdx) => (
                                  <span key={pIdx} className="entity-chip">
                                    <b>{p.name}</b>
                                    {p.role && <small>({p.role})</small>}
                                    {typeof p.confidence === "number" && (
                                      <span className="match-confidence">
                                        {Math.round(p.confidence <= 1 ? p.confidence * 100 : p.confidence)}% match
                                      </span>
                                    )}
                                  </span>
                                ))
                              ) : (
                                <span className="entity-chip muted">None detected</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* DECOMPOSED CLAIMS LIST */}
                      {Array.isArray(parsed.claims) && parsed.claims.length > 0 && (
                        <div className="dossier-claims-container">
                          <div className="claims-header-row">
                            <span className="claims-header-title">
                              Decomposed Atomic Claims ({parsed.claims.length})
                            </span>
                            <span className="claims-policy-note">Forensic decomposition per REWiND Claim Model</span>
                          </div>

                          <div className="claims-cards-list">
                            {parsed.claims.map((clm, idx) => (
                              <div key={idx} className="claim-unit-card">
                                <div className="claim-unit-top">
                                  <span className={`claim-type-pill ${clm.claimType || "presence"}`}>
                                    {(clm.claimType || "presence").toUpperCase()}
                                  </span>
                                  <span className="claim-subject-mention">
                                    Subject: <b>{clm.subjectMention}</b>
                                  </span>
                                  {clm.claimedTime && (
                                    <span className="claim-time-tag">
                                      <Clock size={11} /> {clm.claimedTime}
                                    </span>
                                  )}
                                </div>

                                <p className="claim-statement">{clm.statement}</p>

                                {clm.supportingExcerpt && (
                                  <blockquote className="claim-excerpt">
                                    <span className="excerpt-quote-mark">&ldquo;</span>
                                    <span>{clm.supportingExcerpt}</span>
                                    <span className="excerpt-quote-mark">&rdquo;</span>
                                  </blockquote>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* SOURCE PEDIGREE FOOTNOTE */}
                      <div className="dossier-source-strip">
                        <Scale size={13} className="text-amber" />
                        <span className="source-label">Source Citation:</span>
                        <span className="source-name">
                          {parsed.sourceTitle || parsed.sourcePublisher || "Official Parliamentary / Diplomatic Wire Record"}
                        </span>
                        <code className="source-id-pill">{parsed.sourceId || "src-archive-reference"}</code>
                      </div>

                      {/* ACTION CONTROLS */}
                      <div className="dossier-actions-bar">
                        <button
                          type="button"
                          disabled={submittingCandidateId === c.id}
                          className="forensic-action-btn approve"
                          onClick={() => handleAction("approve", c.id)}
                          title="Verify and publish candidate event into canonical atlas"
                        >
                          {submittingCandidateId === c.id ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={14} />
                          )}
                          <span>{submittingCandidateId === c.id ? "Publishing to Atlas..." : "Approve & Publish to Atlas"}</span>
                        </button>

                        <button
                          type="button"
                          className="forensic-action-btn inspect"
                          onClick={() => setInspectCandidate(c)}
                          title="Inspect raw cryptographic JSON payload and entity graph"
                        >
                          <Code2 size={14} />
                          <span>Inspect Full Dossier</span>
                        </button>

                        <button
                          type="button"
                          disabled={submittingCandidateId === c.id}
                          className="forensic-action-btn reject"
                          onClick={() => setRejectingCandidate(c)}
                          title="Reject candidate with forensic audit reasoning"
                        >
                          <XCircle size={14} />
                          <span>Reject Candidate</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: SPACETIME DUPLICATE MERGES */}
        {activeTab === "duplicates" && (
          <section id="tabpanel-duplicates" role="tabpanel" aria-labelledby="tab-duplicates" className="console-tab-stage">
            {duplicateItems.length === 0 ? (
              <div className="empty-queue-card">
                <GitMerge size={48} className="empty-state-icon text-amber" />
                <h3>No Unresolved Spacetime Duplicates</h3>
                <p>
                  All newly ingested candidate streams have either been verified as distinct historical events or
                  smoothly reconciled against existing spacetime records.
                </p>
              </div>
            ) : (
              <div className="candidate-card-list">
                {duplicateItems.map((c: CandidateItem) => {
                  const similarityPct = Math.round((c.duplicateSimilarity || 0) * 100);
                  const parsed = parsedExtractions.get(c.id) || parseCandidateExtraction(c.rawExtraction);
                  const isAutoPublish = c.assignedLane === "auto-publish";
                  const isProvisional = c.assignedLane === "provisional";
                  const targetSlug = c.duplicateMatchId === "evt-1998-10-23-wye-river" ? "wye-river-memorandum-signing" : (c.duplicateMatchId || "");

                  return (
                    <article key={c.id} className="candidate-dossier-card duplicate-highlight">
                      <div className="duplicate-alert-banner">
                        <GitMerge size={16} />
                        <div>
                          <b>Spacetime Duplicate Detected: {similarityPct}% Cosine & Spatial Similarity</b>
                          <p>
                            Matches existing atlas record: <code>{c.duplicateMatchId}</code>. Ingesting will merge
                            corroborating claims without creating duplicate timeline entries.
                          </p>
                        </div>
                      </div>

                      <div className="dossier-header">
                        <div className="dossier-meta-chips">
                          <span className={`lane-badge ${c.assignedLane}`}>
                            {isAutoPublish && <CheckCircle2 size={11} />}
                            {isProvisional && <AlertTriangle size={11} />}
                            {!isAutoPublish && !isProvisional && <AlertCircle size={11} />}
                            <span>{c.assignedLane.replace("-", " ").toUpperCase()} DUPLICATE</span>
                          </span>
                          <span className="precision-badge">
                            <Calendar size={11} /> {c.suggestedDate}
                          </span>
                          <span className="fingerprint-badge">FP: {c.fingerprint.slice(0, 14)}...</span>
                        </div>
                        <div className="dossier-id-tag">
                          <code>{c.id}</code>
                        </div>
                      </div>

                      <div className="dossier-headline-block">
                        <h2>{c.suggestedTitle}</h2>
                        <p className="dossier-summary">{parsed.summary}</p>
                      </div>

                      {/* SIDE-BY-SIDE RECONCILIATION PREVIEW */}
                      <div className="reconciliation-diff-grid">
                        <div className="diff-col incoming">
                          <span className="diff-col-header">Incoming Candidate Evidence</span>
                          <div className="diff-box">
                            <p className="diff-title"><b>Title:</b> {c.suggestedTitle}</p>
                            <p className="diff-place"><b>Location:</b> {c.suggestedPlace || "Unspecified"}</p>
                            <p className="diff-claims"><b>Claims to Add:</b> {parsed.claims?.length || 0} atomic assertions</p>
                          </div>
                        </div>

                        <div className="diff-col existing">
                          <span className="diff-col-header">Existing Canonical Record</span>
                          <div className="diff-box">
                            <p className="diff-title"><b>Target ID:</b> <code>{c.duplicateMatchId}</code></p>
                            <p className="diff-place"><b>Status:</b> Canonical Atlas Event</p>
                            <Link href={`/event/${targetSlug}`} target="_blank" className="diff-link">
                              View Existing Event in Atlas <ExternalLink size={12} />
                            </Link>
                          </div>
                        </div>
                      </div>

                      <div className="dossier-actions-bar">
                        <button
                          type="button"
                          disabled={submittingCandidateId === c.id}
                          className="forensic-action-btn merge"
                          onClick={() => handleAction("merge", c.id, c.duplicateMatchId || undefined)}
                          title="Merge new claims and source links into existing event"
                        >
                          {submittingCandidateId === c.id ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <GitMerge size={14} />
                          )}
                          <span>{submittingCandidateId === c.id ? "Merging..." : "Merge Claims into Existing Record"}</span>
                        </button>

                        <button
                          type="button"
                          disabled={submittingCandidateId === c.id}
                          className="forensic-action-btn approve"
                          onClick={() => handleAction("approve", c.id)}
                          title="Override duplicate detection and publish as distinct event"
                        >
                          <CheckCircle2 size={14} />
                          <span>Publish as Separate Discrete Event</span>
                        </button>

                        <button
                          type="button"
                          disabled={submittingCandidateId === c.id}
                          className="forensic-action-btn reject"
                          onClick={() => setRejectingCandidate(c)}
                          title="Reject this duplicate entry"
                        >
                          <XCircle size={14} />
                          <span>Reject Duplicate</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: PROVISIONAL EVENTS RECHECK */}
        {activeTab === "provisional" && (
          <section id="tabpanel-provisional" role="tabpanel" aria-labelledby="tab-provisional" className="console-tab-stage">
            <div className="audit-ledger-card">
              <div className="ledger-header">
                <div>
                  <h3>Provisional Published Events</h3>
                  <p>
                    Published events awaiting verified Tier-A HTTP fetch proof. Once fetch evidence is recorded,
                    recheck verification here to certify them to verified status.
                  </p>
                </div>
                <div className="ledger-badge">
                  <span>{provisionalPagination.totalCount || provisionalEvents.length} Provisional</span>
                </div>
              </div>

              <div className="console-filter-row" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", padding: "0.75rem 1rem", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                <input
                  type="search"
                  aria-label="Search provisional events by ID, slug, or title"
                  placeholder="Filter by event ID, slug, or title..."
                  value={provisionalQuery}
                  onChange={(e) => setProvisionalQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setProvisionalPage(1);
                      fetchConsoleData({ page: 1, query: provisionalQuery });
                    }
                  }}
                  style={{ flex: "1 1 240px", padding: "0.45rem 0.7rem", borderRadius: "6px", background: "rgba(15,23,42,0.8)", border: "1px solid rgba(255,255,255,0.16)", color: "#f8fafc" }}
                />
                <button
                  type="button"
                  className="inspect-cell-btn"
                  onClick={() => {
                    setProvisionalPage(1);
                    fetchConsoleData({ page: 1, query: provisionalQuery });
                  }}
                >
                  Search
                </button>
              </div>

              <div className="audit-table-wrapper">
                <table className="forensic-audit-table" aria-label="Provisional Published Events">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Event</th>
                      <th scope="col">Event ID</th>
                      <th scope="col">Lane</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {provisionalEvents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="empty-table-cell">
                          No provisional published events currently awaiting verification.
                        </td>
                      </tr>
                    ) : (
                      provisionalEvents.map((evt) => (
                        <tr key={evt.id}>
                          <td className="time-col">
                            <time dateTime={evt.startDate}>{evt.startDate}</time>
                          </td>
                          <td>
                            <Link href={`/event/${evt.slug}`} className="underline font-semibold">
                              {evt.title}
                            </Link>
                          </td>
                          <td className="target-col">
                            <code>{evt.id}</code>
                          </td>
                          <td>
                            <span className="lane-badge provisional">{evt.publicationLane.toUpperCase()}</span>
                          </td>
                          <td className="action-col">
                            <button
                              type="button"
                              className="inspect-cell-btn"
                              disabled={Boolean(verifyingEventIds[evt.id])}
                              onClick={() => handleVerifyProvisionalEvent(evt.id, evt.slug)}
                            >
                              <ShieldCheck size={13} />
                              <span>{verifyingEventIds[evt.id] ? "Checking..." : "Recheck Verification"}</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {provisionalPagination.totalPages > 1 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.75rem 1rem", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                  <span style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>
                    Page {provisionalPagination.page} of {provisionalPagination.totalPages} ({provisionalPagination.totalCount} total)
                  </span>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button
                      type="button"
                      className="inspect-cell-btn"
                      disabled={provisionalPagination.page <= 1}
                      onClick={() => {
                        const prev = Math.max(1, provisionalPagination.page - 1);
                        setProvisionalPage(prev);
                        fetchConsoleData({ page: prev, query: provisionalQuery });
                      }}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="inspect-cell-btn"
                      disabled={provisionalPagination.page >= provisionalPagination.totalPages}
                      onClick={() => {
                        const next = Math.min(provisionalPagination.totalPages, provisionalPagination.page + 1);
                        setProvisionalPage(next);
                        fetchConsoleData({ page: next, query: provisionalQuery });
                      }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 4: PROVENANCE AUDIT LEDGER */}
        {activeTab === "audit" && (
          <section id="tabpanel-audit" role="tabpanel" aria-labelledby="tab-audit" className="console-tab-stage">
            <div className="audit-ledger-card">
              <div className="ledger-header">
                <div>
                  <h3>Immutable Forensic Audit Ledger</h3>
                  <p>Cryptographic, timestamped trace of all autonomous ingestion, policy evaluation, and editorial actions.</p>
                </div>
                <div className="ledger-badge">
                  <span>{audit.length} Operations Logged</span>
                </div>
              </div>

              <div className="audit-table-wrapper">
                <table className="forensic-audit-table" aria-label="Immutable Evidence Engine Audit Log">
                  <thead>
                    <tr>
                      <th scope="col">Recorded At (UTC)</th>
                      <th scope="col">Action</th>
                      <th scope="col">Policy Rule / Trigger</th>
                      <th scope="col">Entity / Candidate</th>
                      <th scope="col">Forensic Trace</th>
                      <th scope="col">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="empty-table-cell">
                          No audit entries recorded in current ledger.
                        </td>
                      </tr>
                    ) : (
                      audit.map((entry) => {
                        let parsed: Record<string, unknown> = {};
                        try {
                          parsed = JSON.parse(entry.details) as Record<string, unknown>;
                        } catch {}

                        return (
                          <tr key={entry.id}>
                            <td className="time-col">
                              <time dateTime={new Date(entry.recordedAt).toISOString()}>
                                {auditDateFormatter.format(new Date(entry.recordedAt))}
                              </time>
                            </td>

                            <td>
                              <span className={`audit-action-tag ${entry.action}`}>
                                {entry.action.toUpperCase()}
                              </span>
                            </td>

                            <td className="rule-col">
                              <code>{entry.ruleId || "MANUAL-REVIEW"}</code>
                            </td>

                            <td className="target-col">
                              <code>{entry.eventId || entry.candidateId || "—"}</code>
                            </td>

                            <td className="details-col">
                              <span className="details-preview">
                                {formatAuditDetailsPreview(entry.action, parsed)}
                              </span>
                            </td>

                            <td className="action-col">
                              <button
                                type="button"
                                className="inspect-cell-btn"
                                onClick={() => setInspectAudit(entry)}
                                title="Inspect full audit record"
                              >
                                <Eye size={13} />
                                <span>Inspect</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: PIPELINE ARCHITECTURE & POLICY STANDARDS */}
        {activeTab === "standards" && (
          <section id="tabpanel-standards" role="tabpanel" aria-labelledby="tab-standards" className="console-tab-stage">
            <div className="standards-architecture-grid">
              <div className="standards-card">
                <div className="standards-icon-box emerald">
                  <ShieldCheck size={24} />
                </div>
                <h3>Lane 1: Strict Auto-Publish</h3>
                <p>
                  Requires an unassailable <b>Tier A Primary Archival Record</b> (e.g., official parliamentary stenographic
                  transcripts, United Nations Secretariat records, unedited broadcast audio) with an entity resolution confidence
                  exceeding <b>95%</b> and unambiguous venue centroid coordinates.
                </p>
                <div className="standards-criteria">
                  <span className="criteria-tag">&ge; 0.95 Entity Confidence</span>
                  <span className="criteria-tag">Tier A Primary Record</span>
                  <span className="criteria-tag">Zero Collision Risk</span>
                </div>
              </div>

              <div className="standards-card">
                <div className="standards-icon-box amber">
                  <AlertTriangle size={24} />
                </div>
                <h3>Lane 2: Provisional Corroboration</h3>
                <p>
                  Applied when events are substantiated by <b>Tier B Contemporary Secondary Reporting</b> (accredited press wire
                  reports filed synchronously by journalists on site) but require additional primary archival corroboration
                  before achieving full unassailable verification.
                </p>
                <div className="standards-criteria">
                  <span className="criteria-tag">&ge; 0.85 Entity Confidence</span>
                  <span className="criteria-tag">Tier B Contemporary Wire</span>
                  <span className="criteria-tag">Corroboration Flagged</span>
                </div>
              </div>

              <div className="standards-card">
                <div className="standards-icon-box crimson">
                  <ShieldAlert size={24} />
                </div>
                <h3>Lane 3: Editorial Scrutiny & Review</h3>
                <p>
                  Any event involving ambiguous person resolution (such as surname collisions e.g., Clinton vs Clinton),
                  disputed claims across differing historical accounts, or low-tier retrospective sources is automatically
                  isolated and diverted to the human editorial console.
                </p>
                <div className="standards-criteria">
                  <span className="criteria-tag">Disputed Primary Accounts</span>
                  <span className="criteria-tag">Ambiguous Resolution</span>
                  <span className="criteria-tag">Senior Editor Sign-Off</span>
                </div>
              </div>
            </div>

            <div className="standards-methodology-banner">
              <div className="banner-icon-col">
                <BookOpen size={28} className="text-amber" />
              </div>
              <div className="banner-content-col">
                <h4>Methodological Verification Standards</h4>
                <p>
                  The REWiND Evidence Engine operates in accordance with the formal <i>Forensic Evidence Methodology</i> and
                  the <i>Event Model v2 Schema</i>. Every discrete statement of presence, speech, and historical action is
                  isolated into atomic claim objects linked to permanent cryptographic citations.
                </p>
                <div className="banner-links">
                  <Link href="/methodology" className="standards-btn">
                    <span>Read Full Methodology (METHODOLOGY.md)</span>
                    <ExternalLink size={13} />
                  </Link>
                  <Link href="/sources" className="standards-btn secondary">
                    <span>Explore Primary Sources Catalog</span>
                    <ExternalLink size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* CANDIDATE DOSSIER INSPECTION MODAL */}
        {inspectCandidate && (
          <div className="forensic-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-candidate-title">
            <div className="forensic-modal-backdrop" onClick={() => setInspectCandidate(null)} />
            <div className="forensic-modal-container" ref={modalContainerRef}>
              <header className="forensic-modal-header">
                <div className="modal-title-wrap">
                  <Code2 size={18} className="text-sky" />
                  <div>
                    <h3 id="modal-candidate-title">Candidate Evidentiary Dossier</h3>
                    <small>Record ID: <code>{inspectCandidate.id}</code> · Fingerprint: <code>{inspectCandidate.fingerprint}</code></small>
                  </div>
                </div>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setInspectCandidate(null)}
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </header>

              <div className="forensic-modal-body">
                <div className="modal-payload-controls">
                  <span className="payload-format-label">Raw Extraction Schema (JSON)</span>
                  <button
                    type="button"
                    className="copy-payload-btn"
                    onClick={() => handleCopyJson(inspectCandidate.rawExtraction)}
                  >
                    {copiedPayload ? <Check size={13} className="text-emerald" /> : <Copy size={13} />}
                    <span>{copiedPayload ? "Copied to Clipboard" : "Copy Payload"}</span>
                  </button>
                </div>

                <pre className="modal-json-block">
                  <code>
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(inspectCandidate.rawExtraction), null, 2);
                      } catch {
                        return inspectCandidate.rawExtraction;
                      }
                    })()}
                  </code>
                </pre>

                <div className="modal-metadata-strip">
                  <div>
                    <b>Assigned Policy Lane:</b> {inspectCandidate.assignedLane.toUpperCase()}
                  </div>
                  <div>
                    <b>Source Classification:</b> {inspectCandidate.primarySourceTier.toUpperCase()}
                  </div>
                  <div>
                    <b>Spacetime Similarity:</b> {inspectCandidate.duplicateSimilarity ? `${Math.round(inspectCandidate.duplicateSimilarity * 100)}%` : "N/A"}
                  </div>
                </div>
              </div>

              <footer className="forensic-modal-footer">
                <button
                  type="button"
                  className="forensic-action-btn approve"
                  onClick={() => {
                    handleAction("approve", inspectCandidate.id);
                    setInspectCandidate(null);
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>Approve & Publish from Inspector</span>
                </button>
                <button type="button" className="refresh-btn" onClick={() => setInspectCandidate(null)}>
                  Close
                </button>
              </footer>
            </div>
          </div>
        )}

        {/* AUDIT RECORD INSPECTION MODAL */}
        {inspectAudit && (
          <div className="forensic-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-audit-title">
            <div className="forensic-modal-backdrop" onClick={() => setInspectAudit(null)} />
            <div className="forensic-modal-container" ref={modalContainerRef}>
              <header className="forensic-modal-header">
                <div className="modal-title-wrap">
                  <Clock size={18} className="text-amber" />
                  <div>
                    <h3 id="modal-audit-title">Audit Ledger Entry #{inspectAudit.id}</h3>
                    <small>Action: <code>{inspectAudit.action}</code> · Trigger: <code>{inspectAudit.ruleId || "MANUAL"}</code></small>
                  </div>
                </div>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setInspectAudit(null)}
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </header>

              <div className="forensic-modal-body">
                <div className="modal-payload-controls">
                  <span className="payload-format-label">Cryptographic Operational Trace (JSON)</span>
                  <button
                    type="button"
                    className="copy-payload-btn"
                    onClick={() => handleCopyJson(inspectAudit.details)}
                  >
                    {copiedPayload ? <Check size={13} className="text-emerald" /> : <Copy size={13} />}
                    <span>{copiedPayload ? "Copied to Clipboard" : "Copy Payload"}</span>
                  </button>
                </div>

                <pre className="modal-json-block">
                  <code>
                    {(() => {
                      try {
                        return JSON.stringify(JSON.parse(inspectAudit.details), null, 2);
                      } catch {
                        return inspectAudit.details;
                      }
                    })()}
                  </code>
                </pre>
              </div>

              <footer className="forensic-modal-footer">
                <button type="button" className="refresh-btn" onClick={() => setInspectAudit(null)}>
                  Close
                </button>
              </footer>
            </div>
          </div>
        )}

        {/* REJECTION REASON CONFIRMATION MODAL */}
        {rejectingCandidate && (
          <div className="forensic-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="modal-reject-title">
            <div className="forensic-modal-backdrop" onClick={closeRejectionModal} />
            <div className="forensic-modal-container" ref={modalContainerRef}>
              <header className="forensic-modal-header">
                <div className="modal-title-wrap">
                  <XCircle size={18} className="text-crimson" />
                  <div>
                    <h3 id="modal-reject-title">Reject Candidate Dossier</h3>
                    <small>Candidate: {rejectingCandidate.suggestedTitle}</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={closeRejectionModal}
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </header>

              <div className="forensic-modal-body">
                <p className="reject-prompt">
                  Please provide a forensic audit rationale for rejecting this candidate. This decision will be
                  permanently recorded in the immutable provenance ledger.
                </p>

                <textarea
                  value={rejectionReasonInput}
                  onChange={(e) => setRejectionReasonInput(e.target.value)}
                  placeholder="e.g., Fails Tier-1 verification: Secondary wire report contradicted by primary UN stenographic plenary transcript."
                  className="forensic-textarea"
                  rows={4}
                  aria-label="Rejection audit reason"
                />
              </div>

              <footer className="forensic-modal-footer">
                <button
                  type="button"
                  className="forensic-action-btn reject"
                  disabled={submittingCandidateId === rejectingCandidate.id}
                  onClick={() =>
                    handleAction(
                      "reject",
                      rejectingCandidate.id,
                      undefined,
                      rejectionReasonInput.trim() || "Editorial rejection per forensic archival review"
                    )
                  }
                >
                  <XCircle size={14} />
                  <span>Confirm Rejection & Log</span>
                </button>

                <button type="button" className="refresh-btn" onClick={closeRejectionModal}>
                  Cancel
                </button>
              </footer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
