"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Compass,
  MapPin,
  Maximize2,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { EventRecord, PersonStayRecord } from "@/lib/rewind/types";
import type { resolveJourneyTransport } from "@/lib/rewind/transport";
import { MapGraphic, type MapVenuePoint } from "./MapGraphic";

export type ActiveJourneyType = ReturnType<typeof resolveJourneyTransport>;
export type ActiveStayType =
  | PersonStayRecord
  | { stayName?: string; venueName?: string; startDate?: string; endDate?: string }
  | null;

export interface CollapsibleMapRailProps {
  events?: EventRecord[];
  allEvents?: EventRecord[];
  venues?: MapVenuePoint[];
  mode?: "chronology" | "venues";
  currentIndex?: number;
  selected?: string;
  onSelect?: (id: string) => void;
  activeStay?: ActiveStayType;
  activeJourney?: ActiveJourneyType | null;
  currentEvent?: EventRecord | null;
  currentVenue?: MapVenuePoint | null;
  progress?: number;
  className?: string;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapseChange?: (collapsed: boolean) => void;
  enableHotkey?: boolean;
}

export function CollapsibleMapRail({
  events = [],
  allEvents,
  venues = [],
  mode = "chronology",
  currentIndex = 0,
  selected,
  onSelect,
  activeStay,
  activeJourney,
  currentEvent,
  currentVenue,
  progress = 0,
  className = "",
  collapsed,
  defaultCollapsed = false,
  onCollapseChange,
  enableHotkey = true,
}: CollapsibleMapRailProps) {
  const isVenueMode = mode === "venues";
  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(defaultCollapsed);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const isControlled = collapsed !== undefined;
  const isCollapsed = isControlled ? collapsed : uncontrolledCollapsed;
  const railRef = useRef<HTMLElement | null>(null);
  const expandBtnRef = useRef<HTMLButtonElement | null>(null);
  const collapseBtnRef = useRef<HTMLButtonElement | null>(null);
  const pendingFocusRef = useRef<"expand" | "collapse" | null>(null);

  const toggleCollapse = useCallback(() => {
    const next = !isCollapsed;
    if (!isControlled) {
      setUncontrolledCollapsed(next);
    }
    onCollapseChange?.(next);
  }, [isCollapsed, isControlled, onCollapseChange]);

  const handleToggleClick = useCallback(
    (source: "expand" | "collapse") => {
      pendingFocusRef.current = source === "collapse" ? "expand" : "collapse";
      toggleCollapse();
    },
    [toggleCollapse]
  );

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    if (isCollapsed && pending === "expand") {
      expandBtnRef.current?.focus();
      pendingFocusRef.current = null;
    } else if (!isCollapsed && pending === "collapse") {
      collapseBtnRef.current?.focus();
      pendingFocusRef.current = null;
    }
  }, [isCollapsed]);

  // Global keyboard shortcut: 'm' or 'M' toggles map rail
  useEffect(() => {
    if (!enableHotkey) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      if (e.key === "m" || e.key === "M") {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (railRef.current?.contains(document.activeElement)) {
            pendingFocusRef.current = isCollapsed ? "collapse" : "expand";
          }
          toggleCollapse();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enableHotkey, isCollapsed, toggleCollapse]);

  const activePoint = isVenueMode ? currentVenue : currentEvent;
  const activeCity = activePoint?.city || "Worldwide";
  const activeCountry = activePoint?.country || "";
  const activeLat = activePoint?.latitude != null ? activePoint.latitude.toFixed(3) : null;
  const activeLng = activePoint?.longitude != null ? activePoint.longitude.toFixed(3) : null;

  return (
    <aside
      ref={railRef}
      id="geospatial-workstation-rail"
      className={`workstation-map-rail transition-all duration-300 ease-in-out ${
        isCollapsed ? "is-collapsed" : "is-expanded"
      } ${isMapFullscreen ? "has-expanded-map" : ""} ${className}`}
      aria-label="Geospatial Map & Telemetry Rail"
      data-expanded={!isCollapsed}
    >
      {isCollapsed && (
        /* MINIMIZED RAIL (64px) */
        <div className="rail-minimized-strip" role="region" aria-label="Minimized Map Rail">
          <button
            ref={expandBtnRef}
            type="button"
            className="rail-toggle-btn expand-btn"
            onClick={() => handleToggleClick("expand")}
            aria-label="Expand map rail (Hotkey: M)"
            title="Expand map rail (Hotkey: M)"
          >
            <PanelLeftOpen size={18} />
            <span className="sr-only">Expand Map</span>
          </button>

          <div className="rail-minimized-indicators" aria-hidden="true">
            <Compass size={16} className="compass-icon text-sky-400" />
            <div className="vertical-label">
              <span>{activeCity}</span>
              {activeLat && activeLng && (
                <small className="mono-coords font-mono">{activeLat}°N</small>
              )}
            </div>
          </div>

          <button
            type="button"
            className="rail-quick-expand-pill"
            onClick={() => handleToggleClick("expand")}
            aria-label="Open Map Stage"
          >
            <Maximize2 size={12} />
            <span>MAP</span>
          </button>
        </div>
      )}

      {/* EXPANDED WORKSTATION RAIL (40% desktop) — kept mounted to preserve WebGL context & camera state */}
      <div
        className="rail-expanded-container"
        hidden={isCollapsed}
        aria-hidden={isCollapsed}
      >
        <div className="rail-header-bar">
          <div className="rail-telemetry-header">
            <div className="telemetry-city-row">
              <MapPin size={14} className="text-sky-400" />
              <span className="telemetry-city font-semibold">{activeCity}</span>
              {activeCountry && (
                <span className="telemetry-country text-slate-400">· {activeCountry}</span>
              )}
            </div>
            {activeLat && activeLng && (
              <div className="telemetry-coords-row font-mono text-xs text-slate-400">
                <span>LAT {activeLat}°</span>
                <span>LNG {activeLng}°</span>
                {!isVenueMode && progress > 0 && <span className="text-sky-400">· {progress}%</span>}
              </div>
            )}
          </div>

          <div className="rail-header-actions">
            {!isVenueMode && activeStay && (
              <span
                className="rail-stay-badge"
                title={`Base of Operations: ${activeStay.stayName || activeStay.venueName}`}
              >
                <span aria-hidden="true">🏨 </span>
                <span className="truncate max-w-[120px]">
                  {activeStay.stayName || activeStay.venueName}
                </span>
              </span>
            )}

            <button
              ref={collapseBtnRef}
              type="button"
              className="rail-toggle-btn collapse-btn"
              onClick={() => handleToggleClick("collapse")}
              aria-label="Minimize map to 64px rail (Hotkey: M)"
              title="Minimize map to 64px rail (Hotkey: M)"
            >
              <PanelLeftClose size={16} />
              <span className="btn-text text-xs">Minimize</span>
            </button>
          </div>
        </div>

        {!isVenueMode && activeJourney?.isJourney && (
          <div className="rail-active-journey-banner" title={activeJourney.description}>
            <Navigation size={13} className="text-amber-400 shrink-0" />
            <span className="truncate">
              {activeJourney.label}: {activeJourney.originCity} → {activeJourney.destinationCity}
            </span>
            <span className="font-mono text-xs ml-auto shrink-0 text-amber-300">
              {activeJourney.formattedDistance}
            </span>
          </div>
        )}

        <div className="rail-map-stage-wrapper">
          <MapGraphic
            mode={mode}
            events={isVenueMode ? [] : events}
            allEvents={isVenueMode ? undefined : allEvents}
            venues={isVenueMode ? venues : undefined}
            currentIndex={currentIndex}
            selected={selected}
            onSelect={onSelect}
            visible={!isCollapsed}
            onExpandedChange={setIsMapFullscreen}
          />
        </div>
      </div>
    </aside>
  );
}
