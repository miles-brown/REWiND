"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Landmark,
  Building2,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Search,
  ArrowLeftRight,
  User,
  History,
  Clock,
  Sparkles,
} from "lucide-react";
import type { ProminentOffice } from "@/lib/rewind/offices";

interface RolesExplorerProps {
  offices: ProminentOffice[];
  initialOfficeId?: string;
}

export function RolesExplorer({ offices, initialOfficeId }: RolesExplorerProps) {
  const [selectedOfficeId, setSelectedOfficeId] = useState<string>(
    initialOfficeId && offices.some((o) => o.id === initialOfficeId)
      ? initialOfficeId
      : offices[0]?.id || "president-of-the-united-states"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [activeHolderIndex, setActiveHolderIndex] = useState<number>(0);
  const railContainerRef = useRef<HTMLDivElement>(null);
  const holderCardRefs = useRef<(HTMLElement | null)[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const handleClearSearch = () => {
    setSearchQuery("");
    setActiveHolderIndex(0);
    searchInputRef.current?.focus();
  };

  const selectedOffice = useMemo(() => {
    return offices.find((o) => o.id === selectedOfficeId) || offices[0];
  }, [offices, selectedOfficeId]);

  // Filtered holders based on search
  const filteredHolders = useMemo(() => {
    if (!selectedOffice) return [];
    if (!searchQuery.trim()) return selectedOffice.holders;
    const q = searchQuery.toLowerCase().trim();
    if (/^\d{4}$/.test(q)) {
      const queryYear = parseInt(q, 10);
      return selectedOffice.holders.filter((h) => {
        if (!h.startDate) return false;
        const startYear = parseInt(h.startDate.slice(0, 4), 10);
        const endYear = h.endDate
          ? parseInt(h.endDate.slice(0, 4), 10)
          : Math.max(new Date().getFullYear(), startYear);
        return queryYear >= startYear && queryYear <= endYear;
      });
    }

    return selectedOffice.holders.filter((h) => {
      return Boolean(
        h.name.toLowerCase().includes(q) ||
        h.ordinalLabel.toLowerCase().includes(q) ||
        (h.party && h.party.toLowerCase().includes(q)) ||
        h.era.toLowerCase().includes(q) ||
        (h.startDate && h.startDate.includes(q)) ||
        (h.endDate && h.endDate.includes(q)) ||
        h.summary.toLowerCase().includes(q)
      );
    });
  }, [selectedOffice, searchQuery]);

  // Unique eras for quick navigation
  const availableEras = useMemo(() => {
    if (!selectedOffice) return [];
    const eras = new Set<string>();
    for (const h of selectedOffice.holders) {
      if (h.era) eras.add(h.era);
    }
    return Array.from(eras);
  }, [selectedOffice]);

  // Active incumbent
  const currentIncumbent = useMemo(() => {
    return selectedOffice?.holders.find((h) => h.isCurrent);
  }, [selectedOffice]);

  // Year span calculated
  const yearSpanText = useMemo(() => {
    if (!selectedOffice || selectedOffice.holders.length === 0) return "";
    const firstYear = selectedOffice.holders[0]?.startDate?.slice(0, 4) || "";
    const hasCurrent = selectedOffice.holders.some((h) => h.isCurrent);
    if (hasCurrent) {
      return `${firstYear} — Present`;
    }
    const lastHolder = selectedOffice.holders[selectedOffice.holders.length - 1];
    const lastYear = lastHolder?.endDate?.slice(0, 4) || lastHolder?.startDate?.slice(0, 4) || "";
    return `${firstYear} — ${lastYear || "Present"}`;
  }, [selectedOffice]);

  // Scrollytelling observer: track which card is currently in view
  useEffect(() => {
    const intersectingMap = new Map<number, { element: Element; lastRatio: number }>();

    const computeCurrentIntersectionRatio = (el: Element, fallbackRatio: number): number => {
      if (typeof window === "undefined") return fallbackRatio;
      const viewportHeight = window.innerHeight || document.documentElement?.clientHeight || 0;
      const viewportWidth = window.innerWidth || document.documentElement?.clientWidth || 0;
      const rect = el.getBoundingClientRect();
      if (viewportHeight <= 0 || viewportWidth <= 0 || rect.height <= 0 || rect.width <= 0) {
        return fallbackRatio;
      }
      // Match rootMargin "-20% 0px -40% 0px" effective root bounds
      const rootTop = viewportHeight * 0.2;
      const rootBottom = viewportHeight * 0.6;
      const visibleTop = Math.max(rect.top, rootTop);
      const visibleBottom = Math.min(rect.bottom, rootBottom);
      const visibleLeft = Math.max(rect.left, 0);
      const visibleRight = Math.min(rect.right, viewportWidth);
      const intersectionHeight = Math.max(0, visibleBottom - visibleTop);
      const intersectionWidth = Math.max(0, visibleRight - visibleLeft);
      return (intersectionHeight * intersectionWidth) / (rect.height * rect.width);
    };

    const recomputeActiveHolder = () => {
      if (intersectingMap.size === 0) return;
      let bestIdx = -1;
      let maxRatio = -1;
      for (const [idx, item] of Array.from(intersectingMap.entries())) {
        const currentRatio = computeCurrentIntersectionRatio(item.element, item.lastRatio);
        if (currentRatio < 0.2) {
          intersectingMap.delete(idx);
          continue;
        }
        item.lastRatio = currentRatio;
        if (currentRatio > maxRatio) {
          maxRatio = currentRatio;
          bestIdx = idx;
        }
      }
      if (bestIdx !== -1) {
        setActiveHolderIndex(bestIdx);
      }
    };

    let rafId: number | null = null;
    const scheduleRecompute = () => {
      if (intersectingMap.size === 0 || rafId !== null || typeof window === "undefined") return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        recomputeActiveHolder();
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const indexStr = entry.target.getAttribute("data-holder-index");
          if (indexStr !== null) {
            const idx = parseInt(indexStr, 10);
            if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
              intersectingMap.set(idx, {
                element: entry.target,
                lastRatio: entry.intersectionRatio,
              });
            } else {
              intersectingMap.delete(idx);
            }
          }
        }
        recomputeActiveHolder();
      },
      {
        root: null,
        rootMargin: "-20% 0px -40% 0px",
        threshold: Array.from({ length: 21 }, (_, i) => Number((i / 20).toFixed(2))),
      }
    );

    const cards = holderCardRefs.current;
    cards.forEach((card) => {
      if (card) observer.observe(card);
    });

    if (typeof window !== "undefined") {
      window.addEventListener("scroll", scheduleRecompute, { passive: true });
      window.addEventListener("resize", scheduleRecompute, { passive: true });
    }

    return () => {
      observer.disconnect();
      if (typeof window !== "undefined") {
        window.removeEventListener("scroll", scheduleRecompute);
        window.removeEventListener("resize", scheduleRecompute);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
      }
    };
  }, [filteredHolders]);

  const scrollToEra = (era: string) => {
    const target = filteredHolders.find((h) => h.era === era);
    if (!target) return;
    const index = filteredHolders.indexOf(target);
    const element = holderCardRefs.current[index];
    if (element) {
      element.scrollIntoView({ behavior: "auto", block: "center" });
    }
  };

  const activeHolder = filteredHolders[activeHolderIndex] || filteredHolders[0];

  return (
    <div className="roles-hub-root">
      {/* 1. Office Selector Ribbon */}
      <section className="roles-selector-ribbon" aria-label="Select prominent constitutional office">
        <div className="roles-selector-scroll">
          {offices.map((office) => {
            const isSelected = office.id === selectedOfficeId;
            return (
              <button
                key={office.id}
                type="button"
                className={`roles-pill-btn ${isSelected ? "roles-pill-btn-active" : ""}`}
                onClick={() => {
                  setSelectedOfficeId(office.id);
                  setSearchQuery("");
                  setActiveHolderIndex(0);
                  window.scrollTo({ top: 200, behavior: "auto" });
                }}
                aria-pressed={isSelected}
              >
                <span className="roles-pill-flag">{office.flag}</span>
                <span className="roles-pill-title">{office.shortTitle}</span>
                <span className="roles-pill-count">{office.holders.length}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Office Overview Card & Active Telemetry */}
      {selectedOffice && (
        <section className="roles-office-overview" aria-label="Office details and telemetry">
          <div className="roles-overview-main">
            <div className="roles-badge-row">
              <span className="roles-jurisdiction-badge">
                <Landmark size={13} aria-hidden="true" />
                {selectedOffice.jurisdiction}
              </span>
              <span className="roles-est-badge">
                <History size={13} aria-hidden="true" />
                Est. {selectedOffice.establishedYear}
              </span>
              {currentIncumbent && (
                <span className="roles-incumbent-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  Incumbent: {currentIncumbent.name}
                </span>
              )}
            </div>

            <h1 className="roles-office-title">
              <span className="roles-office-flag-lg">{selectedOffice.flag}</span>
              {selectedOffice.title}
            </h1>

            <p className="roles-office-desc">{selectedOffice.description}</p>

            <div className="roles-residence-row">
              <Building2 size={15} aria-hidden="true" />
              <span>Official Seat: <b>{selectedOffice.residence}</b></span>
            </div>
          </div>

          <div className="roles-overview-stats">
            <div className="roles-stat-card">
              <span className="roles-stat-number">{selectedOffice.holders.length}</span>
              <span className="roles-stat-label">Documented Tenures</span>
            </div>
            <div className="roles-stat-card">
              <span className="roles-stat-number">{yearSpanText}</span>
              <span className="roles-stat-label">Chronology Span</span>
            </div>
          </div>
        </section>
      )}

      {/* Live status region for screen readers announcing search results */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {filteredHolders.length === 0
          ? `No officeholders match ${searchQuery}.`
          : searchQuery
            ? `${filteredHolders.length} officeholder${filteredHolders.length === 1 ? "" : "s"} match ${searchQuery}.`
            : ""}
      </div>

      {/* 3. Search & Era Fast Navigation Bar */}
      <section className="roles-nav-toolbar" aria-label="Timeline navigation controls">
        <div className="roles-search-wrapper">
          <Search size={16} className="roles-search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveHolderIndex(0);
            }}
            placeholder={`Search ${selectedOffice?.title || "officeholders"} by name, year, party...`}
            className="roles-search-input"
            aria-label="Filter officeholders"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="roles-search-clear"
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        {availableEras.length > 0 && !searchQuery && (
          <div className="roles-eras-bar" aria-label="Jump to historical era">
            <span className="roles-eras-label">ERA JUMP:</span>
            <div className="roles-eras-list">
              {availableEras.map((era) => (
                <button
                  key={era}
                  type="button"
                  className="roles-era-tag"
                  onClick={() => scrollToEra(era)}
                >
                  {era}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. Scrollytelling Two-Column Stage */}
      <div className="roles-scrollytelling-layout" ref={railContainerRef}>
        {/* Sticky Left Telemetry HUD */}
        <aside className="roles-scrolly-hud" aria-label="Active succession telemetry HUD">
          <div className="roles-hud-sticky">
            <div className="roles-hud-eyebrow">
              <Sparkles size={13} aria-hidden="true" />
              ACTIVE SCROLLYTELLING FOCUS
            </div>

            {activeHolder ? (
              <div className="roles-hud-card">
                <div className="roles-hud-ordinal">
                  {activeHolder.ordinalLabel}
                  {activeHolder.isCurrent && (
                    <span className="roles-badge-active-pulse">CURRENT</span>
                  )}
                </div>

                <h3 className="roles-hud-name">{activeHolder.name}</h3>

                <div className="roles-hud-dates">
                  <Calendar size={13} aria-hidden="true" />
                  <span>
                    {activeHolder.startDate} — {activeHolder.isCurrent ? "Present" : activeHolder.endDate || "—"}
                  </span>
                </div>

                {activeHolder.party && (
                  <div className="roles-hud-party">
                    Affiliation: <b>{activeHolder.party}</b>
                  </div>
                )}

                <p className="roles-hud-summary">{activeHolder.summary}</p>

                {activeHolder.keyEvents && activeHolder.keyEvents.length > 0 && (
                  <div className="roles-hud-milestones">
                    <span className="roles-hud-milestones-title">Landmark Mandates:</span>
                    <ul>
                      {activeHolder.keyEvents.map((evt, idx) => (
                        <li key={idx}>{evt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="roles-hud-actions">
                  {activeHolder.personSlug ? (
                    <Link
                      href={`/person/${activeHolder.personSlug}`}
                      className="roles-hud-btn roles-hud-btn-primary"
                    >
                      <User size={14} aria-hidden="true" />
                      View Full Dossier
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="roles-dossier-curation-tag">
                      Atlas Dossier in Curation
                    </span>
                  )}

                  {activeHolder.personSlug && (
                    <Link
                      href={`/compare?a=${activeHolder.personSlug}`}
                      className="roles-hud-btn roles-hud-btn-secondary"
                    >
                      <ArrowLeftRight size={14} aria-hidden="true" />
                      Compare Contemporaries
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="roles-hud-empty">Scroll through the succession rail to focus tenures.</div>
            )}

            <div className="roles-hud-footer">
              <Clock size={13} aria-hidden="true" />
              <span>Scroll down for chronological order</span>
            </div>
          </div>
        </aside>

        {/* Right Main Scrollytelling Succession Rail */}
        {filteredHolders.length === 0 ? (
          <div className="roles-succession-rail">
            <div className="roles-no-results">
              <Search size={32} style={{ margin: "0 auto 1rem", opacity: 0.5 }} />
              <h3>No officeholders match &ldquo;{searchQuery}&rdquo;</h3>
              <p>Try searching by surname, presidential number, party, or a four-digit year.</p>
              <button
                type="button"
                className="roles-reset-btn"
                onClick={handleClearSearch}
              >
                Reset Search
              </button>
            </div>
          </div>
        ) : (
          <div
            className="roles-succession-rail"
            role="list"
            aria-label={`${selectedOffice?.title || "Office"} chronological succession timeline`}
          >
            {filteredHolders.map((holder, idx) => {
              const isActive = idx === activeHolderIndex;
              const startYear = holder.startDate ? holder.startDate.slice(0, 4) : "—";
              const endYear = holder.isCurrent ? "Present" : holder.endDate ? holder.endDate.slice(0, 4) : "—";

              return (
                <article
                  key={`${holder.ordinal}-${holder.name}-${holder.startDate}`}
                  data-holder-index={idx}
                  ref={(el) => {
                    holderCardRefs.current[idx] = el;
                  }}
                  className={`roles-scrolly-card ${isActive ? "roles-scrolly-card-active" : ""} ${holder.isCurrent ? "roles-scrolly-card-incumbent" : ""
                    }`}
                  role="listitem"
                  aria-current={isActive ? "true" : undefined}
                >
                  {/* Timeline Rail Indicator */}
                  <div className="roles-rail-spine" aria-hidden="true">
                    <div className={`roles-rail-node ${holder.isCurrent ? "roles-node-pulsing" : ""}`} />
                  </div>

                  <div className="roles-card-inner">
                    {/* Header */}
                    <div className="roles-card-top">
                      <div className="roles-card-labels">
                        <span className="roles-ordinal-chip">{holder.ordinalLabel}</span>
                        {holder.party && (
                          <span className="roles-party-chip">{holder.party}</span>
                        )}
                        <span className="roles-era-chip">{holder.era}</span>
                      </div>

                      <div className="roles-tenure-tag">
                        <Calendar size={13} aria-hidden="true" />
                        <span>{startYear} — {endYear}</span>
                        {holder.isCurrent && (
                          <span className="roles-current-badge">
                            <CheckCircle2 size={11} aria-hidden="true" /> Active
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Person Identity */}
                    <div className="roles-person-row">
                      {holder.personSlug ? (
                        <Link
                          href={`/person/${holder.personSlug}`}
                          className="roles-monogram roles-monogram-link"
                          aria-label={`View dossier for ${holder.name}`}
                        >
                          {holder.name
                            .split(" ")
                            .map((n) => n[0])
                            .filter(Boolean)
                            .slice(0, 2)
                            .join("")}
                        </Link>
                      ) : (
                        <div className="roles-monogram" aria-hidden="true">
                          {holder.name
                            .split(" ")
                            .map((n) => n[0])
                            .filter(Boolean)
                            .slice(0, 2)
                            .join("")}
                        </div>
                      )}

                      <div className="roles-person-meta">
                        <h2 className="roles-person-name">
                          {holder.personSlug ? (
                            <Link href={`/person/${holder.personSlug}`} className="roles-person-link">
                              {holder.name}
                            </Link>
                          ) : (
                            holder.name
                          )}
                        </h2>
                        <span className="roles-exact-dates">
                          Exact Mandate: {holder.startDate} to {holder.isCurrent ? "Present" : holder.endDate || "Unrecorded"}
                        </span>
                      </div>
                    </div>

                    {/* Historiographical Mandate Summary */}
                    <p className="roles-mandate-summary">{holder.summary}</p>

                    {/* Key Events Chips */}
                    {holder.keyEvents && holder.keyEvents.length > 0 && (
                      <div className="roles-events-chips" aria-label="Key historical events during tenure">
                        {holder.keyEvents.map((evt, eIdx) => (
                          <span key={eIdx} className="roles-event-chip">
                            {evt}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Card Footer Actions */}
                    <div className="roles-card-actions">
                      {holder.personSlug ? (
                        <Link
                          href={`/person/${holder.personSlug}`}
                          className="roles-action-link roles-action-primary"
                        >
                          <User size={13} aria-hidden="true" />
                          View Dossier & Timeline
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="roles-action-disabled">
                          Atlas Dossier in Curation
                        </span>
                      )}

                      {holder.personSlug && (
                        <Link
                          href={`/compare?a=${holder.personSlug}`}
                          className="roles-action-link roles-action-subtle"
                        >
                          <ArrowLeftRight size={13} aria-hidden="true" />
                          Cross-Examine
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
