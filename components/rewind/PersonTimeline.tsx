"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CirclePause,
  CirclePlay,
  ExternalLink,
  Film,
  Gauge,
  HelpCircle,
  MapPin,
  MessageSquareQuote,
  Quote,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react";
import { Slider } from "@/components/ui/slider";
import type { EventRecord, PersonRecord as Person, SourceRecord } from "@/lib/rewind";
import { isRemoteParticipant, sortParticipantsByPrecedence } from "@/lib/rewind/types";
import { formatEventVenue } from "@/lib/rewind/utils";
import { isStandardIsoDate, formatTimelineDate, compareTimelineDates, extractYearFromDate } from "@/lib/rewind/dates";
import { resolveJourneyTransport } from "@/lib/rewind/transport";
import { resolveActiveStay } from "@/lib/rewind/travel";
import { CollapsibleMapRail } from "./CollapsibleMapRail";
import { CitationModal } from "./CitationModal";
import { MediaDrawer } from "./MediaDrawer";
import { DiscrepancyViewer } from "./DiscrepancyViewer";

export function PersonTimeline({
  person,
  records,
  sources = [],
}: {
  person: Person;
  records: EventRecord[];
  sources?: SourceRecord[];
}) {
  const ordered = useMemo(
    () => [...records].sort((a, b) => compareTimelineDates(a.startDate, b.startDate)),
    [records]
  );

  const [index, setIndex] = useState(() => {
    if (typeof window !== "undefined" && records.length) {
      const sorted = [...records].sort((a, b) => compareTimelineDates(a.startDate, b.startDate));
      const params = new URLSearchParams(window.location.search);
      const targetSlug = params.get("evt") || params.get("event");
      if (targetSlug) {
        const foundIdx = sorted.findIndex(
          (r) => r.slug === targetSlug || r.id === targetSlug
        );
        if (foundIdx >= 0) return foundIdx;
      }
    }
    return 0;
  });

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1600);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const [citeOpen, setCiteOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaInitialMode, setMediaInitialMode] = useState<"video" | "quotes" | "audio">("video");
  const [auditOpen, setAuditOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [mapCollapsed, setMapCollapsed] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabled] = useState(true);
  const timelineRef = useRef<HTMLElement | null>(null);
  const expandConsoleBtnRef = useRef<HTMLButtonElement | null>(null);
  const minimizeConsoleBtnRef = useRef<HTMLButtonElement | null>(null);
  const pendingConsoleFocusRef = useRef<"expand" | "minimize" | null>(null);

  useEffect(() => {
    const pending = pendingConsoleFocusRef.current;
    if (!pending) return;
    if (consoleCollapsed && pending === "expand") {
      expandConsoleBtnRef.current?.focus();
      pendingConsoleFocusRef.current = null;
    } else if (!consoleCollapsed && pending === "minimize") {
      minimizeConsoleBtnRef.current?.focus();
      pendingConsoleFocusRef.current = null;
    }
  }, [consoleCollapsed]);

  // Milestone epochs (earliest event in each distinct decade)
  const epochs = useMemo(() => {
    const map = new Map<string, number>();
    ordered.forEach((rec, idx) => {
      const year = extractYearFromDate(rec.startDate);
      if (year !== null) {
        const decade = `${Math.floor(year / 10) * 10}s`;
        if (!map.has(decade)) {
          map.set(decade, idx);
        }
      }
    });
    return Array.from(map.entries()).map(([decade, epochIdx]) => {
      const recYear = extractYearFromDate(ordered[epochIdx]?.startDate);
      return {
        decade,
        index: epochIdx,
        year: recYear !== null ? String(recYear) : "",
      };
    });
  }, [ordered]);

  // Bidirectional interval playback
  useEffect(() => {
    if (!playing || ordered.length < 2) return;
    const timer = setInterval(() => {
      setIndex((i) => {
        if (direction === "forward") {
          if (i + 1 >= ordered.length - 1) {
            setPlaying(false);
            return ordered.length - 1;
          }
          return i + 1;
        } else {
          if (i - 1 <= 0) {
            setPlaying(false);
            return 0;
          }
          return i - 1;
        }
      });
    }, speed);
    return () => clearInterval(timer);
  }, [playing, speed, direction, ordered.length]);

  const safeIndex = ordered.length
    ? Math.min(Math.max(index, 0), ordered.length - 1)
    : 0;

  const moveTo = useCallback((next: number) => {
    setPlaying(false);
    if (!ordered.length) return;
    const clamped = Math.min(Math.max(next, 0), ordered.length - 1);
    setIndex(clamped);
    if (typeof window !== "undefined" && ordered[clamped]) {
      const url = new URL(window.location.href);
      url.searchParams.set("evt", ordered[clamped].slug);
      window.history.replaceState(null, "", url.toString());
    }
  }, [ordered]);

  // Component-scoped keyboard shortcut handler (WCAG 2.1.4: active only when focused & single-key shortcuts are switchable)
  const handleTimelineKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl instanceof HTMLInputElement ||
        targetEl instanceof HTMLTextAreaElement ||
        targetEl instanceof HTMLSelectElement ||
        targetEl?.isContentEditable
      ) {
        return;
      }

      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
      const lowerKey = e.key.toLowerCase();

      // Switchable single-key shortcut: 't' / 'T' toggles bottom console
      if (shortcutsEnabled && lowerKey === "t" && !hasModifier) {
        e.preventDefault();
        if (document.activeElement === expandConsoleBtnRef.current) {
          pendingConsoleFocusRef.current = "minimize";
        } else if (document.activeElement === minimizeConsoleBtnRef.current) {
          pendingConsoleFocusRef.current = "expand";
        }
        setConsoleCollapsed((prev) => !prev);
        return;
      }

      if (!ordered.length) return;

      // Preserve native activation on interactive buttons and links (e.g. Space)
      if (
        targetEl instanceof HTMLButtonElement ||
        targetEl instanceof HTMLAnchorElement ||
        Boolean(targetEl?.closest?.("button, a, [role='button'], [role='link']"))
      ) {
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        moveTo(e.shiftKey ? safeIndex + 5 : safeIndex + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveTo(e.shiftKey ? safeIndex - 5 : safeIndex - 1);
      } else if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        const atEdge =
          (direction === "forward" && safeIndex === ordered.length - 1) ||
          (direction === "backward" && safeIndex === 0);
        if (!atEdge) {
          setPlaying((prev) => !prev);
        }
      } else if (e.key === "Home") {
        e.preventDefault();
        moveTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        moveTo(ordered.length - 1);
      } else if (shortcutsEnabled && !hasModifier && lowerKey === "r") {
        e.preventDefault();
        setDirection((prev) => (prev === "forward" ? "backward" : "forward"));
      } else if (shortcutsEnabled && !hasModifier && lowerKey === "v") {
        const ev = ordered[safeIndex];
        const vCount = (ev?.media || []).filter(
          (m) => m.kind === "video" || m.kind.toLowerCase().includes("video") || Boolean((m as { embedUrl?: string }).embedUrl)
        ).length;
        if (vCount > 0) {
          e.preventDefault();
          setMediaInitialMode("video");
          setMediaOpen(true);
        }
      } else if (shortcutsEnabled && !hasModifier && lowerKey === "q") {
        const ev = ordered[safeIndex];
        if (ev?.quotes && ev.quotes.length > 0) {
          e.preventDefault();
          setMediaInitialMode("quotes");
          setMediaOpen(true);
        }
      } else if (shortcutsEnabled && !hasModifier && e.key === "?") {
        e.preventDefault();
        setShowHelp((prev) => !prev);
      }
    },
    [ordered, safeIndex, direction, moveTo, shortcutsEnabled]
  );

  const event = ordered[safeIndex];

  const prevRecordedEvent = useMemo(() => {
    if (!event) return null;
    for (let i = safeIndex - 1; i >= 0; i--) {
      const candidate = ordered[i];
      if (candidate && candidate.latitude != null && candidate.longitude != null) {
        return candidate;
      }
    }
    return null;
  }, [ordered, safeIndex, event]);

  const activeJourney = useMemo(() => {
    if (!event || event.latitude == null || event.longitude == null) {
      return null;
    }
    return resolveJourneyTransport(prevRecordedEvent, event);
  }, [event, prevRecordedEvent]);



  const activeStay = useMemo(() => {
    if (event?.activeStayLocation) return event.activeStayLocation;
    if (person?.stays && person.stays.length > 0 && event?.startDate) {
      return resolveActiveStay(person.stays, event.startDate);
    }
    return null;
  }, [event, person]);

  const choose = useCallback(
    (id: string) => {
      const next = ordered.findIndex((record) => record.id === id);
      if (next >= 0) moveTo(next);
    },
    [ordered, moveTo]
  );

  const visibleEvents = useMemo(
    () => ordered.slice(0, safeIndex + 1),
    [ordered, safeIndex]
  );

  if (!ordered.length || !event) {
    return (
      <div className="person-timeline-zero-state" role="region" aria-label="Chronology status">
        <Calendar className="zero-state-icon" size={28} />
        <h3>No Chronology Added Yet</h3>
        <p>
          This biographical profile is published in the directory, but dated chronological timeline events have not yet been ingested into this edition for {person.name}.
        </p>
      </div>
    );
  }

  const source =
    event.sources?.[0] ||
    (event.sourceIds?.[0]
      ? sources.find((s) => s.id === event.sourceIds[0])
      : undefined);

  const stageFormattedDate = formatTimelineDate(
    event.startDate,
    event.timePrecision || event.datePrecision,
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }
  );
  const consoleFormattedDate = formatTimelineDate(
    event.startDate,
    event.timePrecision || event.datePrecision,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    }
  );

  const progress = Math.round(((safeIndex + 1) / ordered.length) * 100);
  const isPlayDisabled =
    (direction === "forward" && safeIndex === ordered.length - 1) ||
    (direction === "backward" && safeIndex === 0);

  return (
    <section
      ref={timelineRef}
      tabIndex={-1}
      onKeyDown={handleTimelineKeyDown}
      className="person-time-machine"
      aria-label={`${person.name} chronological timeline`}
    >
      {/* Live Region for Screen Readers: announces timeline playback status and selected event updates */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {playing
          ? `Timeline playing ${direction === "backward" ? "in reverse (REWIND mode)" : "forward"}. Event ${safeIndex + 1} of ${ordered.length}: ${event.startDate}, ${event.eventName} in ${event.city}.`
          : `Selected event ${safeIndex + 1} of ${ordered.length}: ${event.startDate}, ${event.eventName} in ${event.city}.`}
      </div>

      <div className="person-time-status">
        <div className="status-left">
          <span className="live-pulse" />
          <small>REWINDING</small>
          <b>{person.name}</b>
        </div>
        <div className="status-right-tools">
          <button
            type="button"
            className="keyboard-help-btn"
            onClick={() => setShortcutsEnabled((prev) => !prev)}
            aria-pressed={shortcutsEnabled}
            aria-label={shortcutsEnabled ? "Disable single-key shortcuts" : "Enable single-key shortcuts"}
            title="Toggle single-key keyboard shortcuts (T, M, R, V, Q)"
          >
            <span>Shortcuts: {shortcutsEnabled ? "On" : "Off"}</span>
          </button>
          <button
            type="button"
            className="keyboard-help-btn"
            onClick={() => setShowHelp(!showHelp)}
            aria-label="Toggle keyboard shortcuts reference"
          >
            <HelpCircle size={14} />
            <span>Hotkeys</span>
          </button>
          <p>
            <strong>{safeIndex + 1}</strong> of {ordered.length} documented events
          </p>
        </div>
      </div>

      {showHelp && (
        <div className="shortcuts-bar" role="region" aria-label="Timeline keyboard shortcuts">
          <span><kbd>←</kbd> / <kbd>→</kbd> Prev/Next</span>
          <span><kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd> ±5 Events</span>
          <span><kbd>Space</kbd> Play/Pause</span>
          <span><kbd>V</kbd> Watch Footage</span>
          <span><kbd>Q</kbd> View Quotes</span>
          <span><kbd>Home</kbd> / <kbd>End</kbd> First/Last</span>
          <span><kbd>R</kbd> {direction === "forward" ? "Switch to Rewind" : "Switch to Forward"}</span>
          <button onClick={() => setShowHelp(false)} aria-label="Hide shortcuts">×</button>
        </div>
      )}

      <div className={`person-time-main workstation-split-stage ${mapCollapsed ? "map-minimized" : "map-expanded"}`}>
        {/* Sticky Left Rail: Collapsible Map Stage */}
        <CollapsibleMapRail
          events={visibleEvents}
          allEvents={ordered}
          currentIndex={safeIndex}
          selected={event.id}
          onSelect={choose}
          activeStay={activeStay}
          activeJourney={activeJourney}
          currentEvent={event}
          progress={progress}
          collapsed={mapCollapsed}
          onCollapseChange={setMapCollapsed}
          enableHotkey={shortcutsEnabled}
        />

        {/* Scrollable Right Chronology Column */}
        <div className="workstation-chronology-column">
          <article className="person-event-stage" key={event.id} aria-live="polite">
          <div className="person-event-kicker">
            <span>{extractYearFromDate(event.startDate) ?? event.startDate}</span>
            <span
              className={`status ${event.verificationStatus || "provisional"}`}
              title={`Verification: ${event.verificationStatus || "provisional"} · Confidence: ${event.confidence || "limited"}`}
            >
              {event.verificationStatus || "provisional"}
            </span>
            <span
              className="kicker-confidence-badge"
              title={`Confidence level: ${event.confidence || "limited"}`}
            >
              {event.confidence || "limited"}
            </span>
            {activeStay && (
              <span
                className="base-of-operations-pill"
                title={`Base of Operations: ${activeStay.stayName || activeStay.venueName} (${activeStay.startDate} to ${activeStay.endDate || "ongoing"})`}
              >
                <span aria-hidden="true">🏨 </span>
                <span>Base: {activeStay.stayName || activeStay.venueName}</span>
              </span>
            )}
            {event.isRemoteAttendance && (
              <span
                className="remote-attendance-badge"
                title={`Remote attendee: ${event.remoteLocationLabel || "Telecommunication / broadcast appearance"}`}
              >
                <span aria-hidden="true">📡</span> {event.remoteLocationLabel || "Remote Attendee"}
              </span>
            )}
            {activeJourney?.isJourney && (
              <div className="stage-journey-pill" title={activeJourney.description}>
                <span className="journey-emoji">{activeJourney.emoji}</span>
                <span className="journey-text" title={activeJourney.description}>
                  {activeJourney.label}: {activeJourney.originCity} → {activeJourney.destinationCity}
                </span>
                <span className="journey-distance">{activeJourney.formattedDistance}</span>
              </div>
            )}
          </div>
          <time
            dateTime={isStandardIsoDate(event.startDate) ? event.startDate : undefined}
            title={!isStandardIsoDate(event.startDate) ? "Non-standard archival date format" : undefined}
          >
            {stageFormattedDate}
            {event.localStartTime ? ` · ${event.localStartTime}` : ""}
            {!isStandardIsoDate(event.startDate) && (
              <span className="sr-only"> (Non-standard archival date)</span>
            )}
            <span
              className="time-precision-tag"
              title={`${event.timePrecision || event.datePrecision || "exact-day"} precision`}
            >
              ({event.timePrecision || event.datePrecision || "exact-day"})
            </span>
          </time>
          <h2>{event.eventName}</h2>
          <p className="event-place">
            <MapPin />
            {formatEventVenue(event)}
            <small>
              {[event.city, event.country].filter(Boolean).join(", ")}
              {event.isRemoteAttendance && event.mainVenueName
                ? " · Remote Attendee Location"
                : ` · ${event.locationPrecision || "unestablished"} precision`}
            </small>
          </p>
          {event.isRemoteAttendance && event.mainVenueName && (
            <p className="remote-main-stage-context">
              <small>
                Broadcast / Main Venue: <strong>{event.mainVenueName}</strong>
                {event.mainCity ? `, ${event.mainCity}` : ""}
                {event.mainCountry ? `, ${event.mainCountry}` : ""}
              </small>
            </p>
          )}

          {event.participantNarrative && (
            <div className="timeline-narrative-box">
              <p>{event.participantNarrative}</p>
            </div>
          )}

          <div className="detail-tags">
            {(event.eventTypes?.length ? event.eventTypes : (event.categories ?? [])).map((type) => (
              <span key={type}>{type}</span>
            ))}
          </div>
          <div className="person-event-participants">
            <small>DOCUMENTED WITH</small>
            <div>
              {sortParticipantsByPrecedence(event.participants).map((participant) => {
                const isRemotePart = isRemoteParticipant(participant);
                const capacityLabel = participant.capacityTitle || participant.role;
                return participant.slug ? (
                  <Link
                    key={participant.personId}
                    href={`/person/${participant.slug}`}
                  >
                    <span className="participant-name-wrap">
                      {participant.isCentralFigure && (
                        <>
                          <span className="central-pill" title="Central Figure" aria-hidden="true">★</span>
                          <span className="sr-only">Central Figure </span>
                        </>
                      )}
                      {participant.name}
                      {isRemotePart && (
                        <>
                          <span className="remote-micro-badge" title="Remote Attendee" aria-hidden="true">📡</span>
                          <span className="sr-only"> (Remote Attendee)</span>
                        </>
                      )}
                    </span>
                    <span>{capacityLabel}</span>
                  </Link>
                ) : (
                  <span
                    key={participant.personId}
                    className="participant-unlinked"
                  >
                    <span className="participant-name-wrap">
                      {participant.isCentralFigure && (
                        <>
                          <span className="central-pill" title="Central Figure" aria-hidden="true">★</span>
                          <span className="sr-only">Central Figure </span>
                        </>
                      )}
                      {participant.name}
                      {isRemotePart && (
                        <>
                          <span className="remote-micro-badge" title="Remote Attendee" aria-hidden="true">📡</span>
                          <span className="sr-only"> (Remote Attendee)</span>
                        </>
                      )}
                    </span>
                    <span>{capacityLabel}</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="evidence-summary">
            <div>
              <small>EVIDENCE</small>
              <b>{source?.title || "Archival Record"}</b>
              <span>
                {source?.publisher || "Primary documentation"}
                {event.medium?.length ? ` · ${event.medium.join(", ")}` : ""}
              </span>
            </div>
            <div className="evidence-actions">
              {source && (
                <button
                  className="cite-btn"
                  onClick={() => setCiteOpen(true)}
                  aria-label="Cite this historical record"
                >
                  <Quote size={14} />
                  <span>Cite</span>
                </button>
              )}
              {/* Dedicated Footage CTA Button */}
              {(event.media || []).some(
                (m) => m.kind === "video" || m.kind.toLowerCase().includes("video") || Boolean((m as { embedUrl?: string }).embedUrl)
              ) && (
                <button
                  className="cite-btn video-highlight"
                  onClick={() => {
                    setMediaInitialMode("video");
                    setMediaOpen(true);
                  }}
                  aria-label="Open archival video footage"
                >
                  <Film size={14} className="video-btn-icon" />
                  <span>
                    Footage (
                    {(event.media || []).filter(
                      (m) => m.kind === "video" || m.kind.toLowerCase().includes("video") || Boolean((m as { embedUrl?: string }).embedUrl)
                    ).length}
                    )
                  </span>
                </button>
              )}
              {/* Verbatim Quotes Button */}
              {event.quotes && event.quotes.length > 0 && (
                <button
                  className="cite-btn highlight quote-highlight"
                  onClick={() => {
                    setMediaInitialMode("quotes");
                    setMediaOpen(true);
                  }}
                  aria-label="Open speech quotes and audio excerpts"
                >
                  <MessageSquareQuote size={14} />
                  <span>Quotes ({event.quotes.length})</span>
                </button>
              )}
              {/* Fallback Media Button if only non-video media and no quotes */}
              {!(event.media || []).some(
                (m) => m.kind === "video" || m.kind.toLowerCase().includes("video") || Boolean((m as { embedUrl?: string }).embedUrl)
              ) && (!event.quotes || event.quotes.length === 0) && event.media && event.media.length > 0 && (
                <button
                  className="cite-btn highlight"
                  onClick={() => {
                    setMediaInitialMode("audio");
                    setMediaOpen(true);
                  }}
                  aria-label="Open archival media and audio records"
                >
                  <Volume2 size={14} />
                  <span>Media ({event.media.length})</span>
                </button>
              )}
              <button
                className="cite-btn"
                onClick={() => setAuditOpen(true)}
                aria-label="Open forensic evidentiary audit"
              >
                <ShieldAlert size={14} />
                <span>Audit</span>
              </button>
              {source?.url && (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open source from ${source.publisher || "archive"}`}
                >
                  <ExternalLink />
                </a>
              )}
            </div>
          </div>
          <Link className="primary-link" href={`/event/${event.slug}`}>
            Open complete event record <ArrowRight />
          </Link>
        </article>
      </div>
    </div>

      <div className={`person-time-console transition-all duration-300 ${consoleCollapsed ? "is-collapsed" : "is-expanded"}`}>
        {consoleCollapsed ? (
          /* QUICK-COLLAPSE MICRO-BAR (38px height) */
          <div className="console-micro-bar" role="toolbar" aria-label="Compact timeline controls">
            <div className="micro-date-pill">
              <Calendar size={13} className="text-sky-400" />
              <span>{consoleFormattedDate}</span>
            </div>

            <div className="micro-counter">
              <span className="font-semibold text-slate-100">{safeIndex + 1}</span>
              <span className="text-slate-400"> / {ordered.length}</span>
            </div>

            <div className="micro-controls">
              <button
                type="button"
                onClick={() => moveTo(safeIndex - 1)}
                disabled={safeIndex === 0}
                aria-label="Previous event"
                className="micro-ctrl-btn"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="micro-play-btn"
                onClick={() => setPlaying((value) => !value)}
                disabled={isPlayDisabled}
                aria-pressed={playing}
                aria-label={playing ? "Pause timeline" : "Play timeline"}
              >
                {playing ? <CirclePause size={16} /> : <CirclePlay size={16} />}
              </button>
              <button
                type="button"
                onClick={() => moveTo(safeIndex + 1)}
                disabled={safeIndex === ordered.length - 1}
                aria-label="Next event"
                className="micro-ctrl-btn"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="micro-event-title truncate">
              {event?.eventName}
            </div>

            <button
              ref={expandConsoleBtnRef}
              type="button"
              className="console-expand-toggle-btn"
              onClick={() => {
                pendingConsoleFocusRef.current = "minimize";
                setConsoleCollapsed(false);
              }}
              aria-label="Expand full scrubber (Hotkey: T)"
              title="Expand full scrubber (Hotkey: T)"
            >
              <ChevronUp size={14} />
              <span>Expand Scrubber</span>
            </button>
          </div>
        ) : (
          /* FULL TIMELINE CONSOLE */
          <>
            <div className="console-date">
              <small>CURRENT EVENT</small>
              <b>
                {consoleFormattedDate}
              </b>
            </div>

            <div className="play-controls" role="toolbar" aria-label="Timeline playback controls">
              <button
                onClick={() => moveTo(0)}
                disabled={safeIndex === 0}
                aria-label="First event"
              >
                <SkipBack />
              </button>
              <button
                onClick={() => moveTo(safeIndex - 1)}
                disabled={safeIndex === 0}
                aria-label="Previous event"
              >
                <ChevronLeft />
              </button>
              <button
                className="main-play"
                onClick={() => setPlaying((value) => !value)}
                disabled={isPlayDisabled}
                aria-pressed={playing}
                aria-label={
                  playing
                    ? "Pause timeline"
                    : direction === "forward"
                    ? "Play timeline forward"
                    : "Play timeline in reverse (REWIND)"
                }
              >
                {playing ? <CirclePause /> : <CirclePlay />}
              </button>
              <button
                onClick={() => moveTo(safeIndex + 1)}
                disabled={safeIndex === ordered.length - 1}
                aria-label="Next event"
              >
                <ChevronRight />
              </button>
              <button
                onClick={() => moveTo(ordered.length - 1)}
                disabled={safeIndex === ordered.length - 1}
                aria-label="Last event"
              >
                <SkipForward />
              </button>
              <button
                className={`direction-toggle-btn ${direction === "backward" ? "rewind-active" : ""}`}
                onClick={() =>
                  setDirection((prev) => (prev === "forward" ? "backward" : "forward"))
                }
                aria-pressed={direction === "backward"}
                aria-label={`Playback direction: ${direction}. Click to toggle.`}
                title={direction === "forward" ? "Forward Mode" : "REWIND Mode (Reverse)"}
              >
                {direction === "forward" ? <RotateCw size={15} /> : <RotateCcw size={15} />}
                <span className="direction-label">{direction === "forward" ? "FWD" : "REW"}</span>
              </button>
            </div>

            <div className="slider-wrap">
              <div className="epoch-rail" role="group" aria-label="Jump to decade milestones">
                {epochs.map((ep) => {
                  const isActive =
                    safeIndex >= ep.index &&
                    (epochs.find(
                      (nextEp, nIdx) =>
                        nIdx === epochs.indexOf(ep) + 1 && safeIndex >= nextEp.index
                    ) === undefined);
                  return (
                    <button
                      key={ep.decade}
                      className={`epoch-badge ${isActive ? "active" : ""}`}
                      onClick={() => moveTo(ep.index)}
                      aria-label={`Jump to ${ep.decade}`}
                      aria-pressed={isActive}
                    >
                      {ep.decade}
                    </button>
                  );
                })}
              </div>

              <div className="slider-heading">
                <span>{ordered[0]?.startDate || "—"}</span>
                <b>{ordered.length ? `Event ${safeIndex + 1} of ${ordered.length}` : "No events"}</b>
                <span>{ordered.at(-1)?.startDate || "—"}</span>
              </div>

              <Slider
                aria-label={`${person.name} timeline position`}
                aria-valuemin={0}
                aria-valuemax={Math.max(0, ordered.length - 1)}
                aria-valuenow={ordered.length ? safeIndex : 0}
                aria-valuetext={
                  event
                    ? `${safeIndex + 1} of ${ordered.length}: ${event.startDate}, ${event.eventName}`
                    : "No timeline events available"
                }
                getAriaValueText={(val) => {
                  const ev = ordered[val];
                  return ev ? `Event ${val + 1} of ${ordered.length}: ${ev.startDate}, ${ev.eventName}` : "";
                }}
                getAriaLabel={() => `${person.name} timeline chronology slider`}
                min={0}
                max={Math.max(0, ordered.length - 1)}
                step={1}
                value={[safeIndex]}
                disabled={ordered.length === 0}
                onValueChange={(value) => moveTo(value[0])}
              />

              <div className="slider-dates">
                <span>{ordered[0]?.eventName ? `${ordered[0].eventName.slice(0, 24)}…` : "—"}</span>
                <b>{event ? `${event.startDate} · ${event.eventName}` : "No events"}</b>
                <span>{ordered.at(-1)?.eventName ? `${ordered.at(-1)!.eventName.slice(0, 24)}…` : "—"}</span>
              </div>
            </div>

            <div className="console-meta-tools">
              {activeJourney?.isJourney && (
                <div className="console-journey-chip" title={`${activeJourney.label}: ${activeJourney.originCity} → ${activeJourney.destinationCity} (${activeJourney.formattedDistance})`}>
                  <span>{activeJourney.emoji}</span>
                  {activeJourney.departureClock && activeJourney.arrivalClock && (
                    <span className="console-clock-span">{activeJourney.departureClock} → {activeJourney.arrivalClock}</span>
                  )}
                  <small>{activeJourney.formattedDistance}</small>
                </div>
              )}
              <label className="speed">
                <Gauge size={14} />
                <span className="sr-only">Playback speed</span>
                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                >
                  <option value="2600">0.5×</option>
                  <option value="1600">1×</option>
                  <option value="850">2×</option>
                </select>
              </label>

              <button
                ref={minimizeConsoleBtnRef}
                type="button"
                className="console-minimize-toggle-btn"
                onClick={() => {
                  pendingConsoleFocusRef.current = "expand";
                  setConsoleCollapsed(true);
                }}
                aria-label="Minimize scrubber to micro-bar (Hotkey: T)"
                title="Minimize scrubber to micro-bar (Hotkey: T)"
              >
                <ChevronDown size={14} />
                <span>Minimize</span>
              </button>
            </div>
          </>
        )}
      </div>

      {source && (
        <CitationModal
          event={event}
          source={source}
          isOpen={citeOpen}
          onClose={() => setCiteOpen(false)}
        />
      )}

      <MediaDrawer
        event={event}
        isOpen={mediaOpen}
        onClose={() => setMediaOpen(false)}
        initialMode={mediaInitialMode}
      />

      <DiscrepancyViewer
        event={event}
        isOpen={auditOpen}
        onClose={() => setAuditOpen(false)}
      />
    </section>
  );
}
