"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Building,
  CheckCircle2,
  HelpCircle,
  Radio,
  UserCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import type {
  AttendanceMode,
  Confidence,
  Participant,
  ParticipantProminence,
  RemoteConnectionType,
} from "@/lib/rewind/types";
import { STANDARD_CAPACITIES } from "@/lib/rewind/types";

const VALID_ATTENDANCE_MODES = new Set<AttendanceMode>([
  "physical",
  "remote-live",
  "remote-recorded",
  "telephone",
  "written",
  "proxy",
]);

const VALID_PROMINENCES = new Set<ParticipantProminence>([
  "central",
  "featured",
  "panelist",
  "participant",
  "observer",
]);

const VALID_CONFIDENCES = new Set<Confidence>([
  "confirmed",
  "strong",
  "moderate",
  "limited",
  "disputed",
]);

const VALID_REMOTE_CONNECTION_TYPES = new Set<RemoteConnectionType>([
  "satellite-feed",
  "broadcast-link",
  "video-link",
  "zoom",
  "skype",
  "telephone",
]);

export interface AddParticipantModalProps {
  eventId?: string;
  eventName: string;
  existingParticipants?: Participant[];
  existingPersonIds?: string[];
  isOpen: boolean;
  onClose: () => void;
  onAddParticipant: (participant: Participant) => void;
}

export function AddParticipantModal({
  eventId,
  eventName,
  existingParticipants = [],
  existingPersonIds = [],
  isOpen,
  onClose,
  onAddParticipant,
}: AddParticipantModalProps) {
  const idPrefix = useId();
  const titleId = `${idPrefix}-add-participant-title`;
  const personNameId = `${idPrefix}-person-name`;
  const personSlugId = `${idPrefix}-person-slug`;
  const roleId = `${idPrefix}-role`;
  const associationId = `${idPrefix}-association`;
  const attendanceModeId = `${idPrefix}-attendance-mode`;
  const prominenceId = `${idPrefix}-prominence`;
  const confidenceId = `${idPrefix}-confidence`;
  const remoteCityId = `${idPrefix}-remote-city`;
  const remoteCountryId = `${idPrefix}-remote-country`;
  const remoteVenueId = `${idPrefix}-remote-venue`;
  const remoteLatitudeId = `${idPrefix}-remote-latitude`;
  const remoteLongitudeId = `${idPrefix}-remote-longitude`;
  const remoteConnectionTypeId = `${idPrefix}-remote-connection-type`;
  const remoteOverlayTextId = `${idPrefix}-remote-overlay-text`;
  const centralFigureId = `${idPrefix}-central-figure`;

  const modalRef = useRef<HTMLDivElement | null>(null);
  const initialInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [personName, setPersonName] = useState("");
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState(""); // Official title/office
  const [association, setAssociation] = useState<string>("participant"); // Event capacity
  const [attendanceMode, setAttendanceMode] = useState<AttendanceMode>("physical");
  const [presenceConfidence, setPresenceConfidence] = useState<Confidence>("limited");
  const [prominence, setProminence] = useState<ParticipantProminence>("participant");
  const [isCentralFigure, setIsCentralFigure] = useState(false);

  // Remote location state
  const [remoteCity, setRemoteCity] = useState("");
  const [remoteCountry, setRemoteCountry] = useState("");
  const [remoteVenue, setRemoteVenue] = useState("");
  const [remoteLatitude, setRemoteLatitude] = useState("");
  const [remoteLongitude, setRemoteLongitude] = useState("");
  const [remoteConnectionType, setRemoteConnectionType] = useState<RemoteConnectionType>("satellite-feed");
  const [remoteOverlayText, setRemoteOverlayText] = useState("");

  const [validationError, setValidationError] = useState<string | null>(null);

  // Modal focus lifecycle: initial focus, Tab containment, Escape dismissal, and focus restoration
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const raf = requestAnimationFrame(() => {
      (initialInputRef.current || modalRef.current)?.focus();
    });

    const getFocusableElements = (): HTMLElement[] => {
      const container = modalRef.current;
      if (!container) return [];
      const selector = [
        'a[href]:not([tabindex="-1"])',
        'button:not([disabled]):not([tabindex="-1"])',
        'input:not([disabled]):not([tabindex="-1"])',
        'select:not([disabled]):not([tabindex="-1"])',
        'textarea:not([disabled]):not([tabindex="-1"])',
        '[tabindex]:not([tabindex="-1"])',
      ].join(",");
      return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === "Tab") {
        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          e.preventDefault();
          modalRef.current?.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !modalRef.current?.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !modalRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isRemote =
    attendanceMode === "remote-live" ||
    attendanceMode === "remote-recorded" ||
    attendanceMode === "telephone";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedName = personName.trim();
    if (!trimmedName) {
      setValidationError("Please enter the participant's full personal name.");
      return;
    }

    const rawSlug = personId.trim() || trimmedName;
    const slug = rawSlug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug) {
      setValidationError("Please provide an alphanumeric Person ID / Slug for this participant.");
      return;
    }

    // Guard against duplicate addition on this event and any provided global ID list
    if (
      existingParticipants.some(
        (p) =>
          p.personId === slug ||
          p.slug === slug ||
          p.name.toLowerCase() === trimmedName.toLowerCase()
      )
    ) {
      setValidationError(`'${trimmedName}' is already attached to this event.`);
      return;
    }

    if (existingPersonIds.includes(slug)) {
      setValidationError(`Person ID '${slug}' is already in use. Please enter a unique Person ID / Slug.`);
      return;
    }

    let remoteLocation: Participant["remoteLocation"] = undefined;
    if (isRemote) {
      const trimmedRemoteCity = remoteCity.trim();
      const trimmedRemoteCountry = remoteCountry.trim();
      const trimmedRemoteVenue = remoteVenue.trim();
      const trimmedRemoteLat = remoteLatitude.trim();
      const trimmedRemoteLng = remoteLongitude.trim();
      const trimmedRemoteOverlay = remoteOverlayText.trim();

      if (!trimmedRemoteCity || !trimmedRemoteCountry) {
        setValidationError(
          "Remote appearances require both an Origin City and Origin Country."
        );
        return;
      }

      const parsedLat = trimmedRemoteLat !== "" ? Number(trimmedRemoteLat) : Number.NaN;
      const parsedLng = trimmedRemoteLng !== "" ? Number(trimmedRemoteLng) : Number.NaN;
      if (
        !Number.isFinite(parsedLat) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        !Number.isFinite(parsedLng) ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        setValidationError(
          "Remote appearances require valid Origin Latitude (-90 to 90) and Origin Longitude (-180 to 180)."
        );
        return;
      }

      remoteLocation = {
        city: trimmedRemoteCity,
        country: trimmedRemoteCountry,
        venueName: trimmedRemoteVenue || undefined,
        latitude: parsedLat,
        longitude: parsedLng,
        connectionType: remoteConnectionType,
        overlayText: trimmedRemoteOverlay || undefined,
      };
    }

    const newParticipant: Participant = {
      personId: slug,
      slug,
      name: trimmedName,
      role: role.trim() || undefined,
      association,
      attendanceMode,
      presenceConfidence,
      prominence,
      isCentralFigure,
      remoteLocation,
    };

    onAddParticipant(newParticipant);
    onClose();
  };

  return (
    <div
      className="participant-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-event-id={eventId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="participant-modal-content w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#0b151e] border border-[#1e293b] rounded-xl shadow-2xl p-6 text-slate-100 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Users size={18} />
            </div>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-slate-100">
                Add Participant to Event
              </h2>
              <p className="text-xs text-slate-400 truncate max-w-md">{eventName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {validationError && (
          <div className="my-4 p-3 bg-red-950/40 border border-red-500/40 rounded-lg flex items-center gap-2.5 text-xs text-red-200" role="alert">
            <AlertCircle size={15} className="shrink-0 text-red-400" />
            <span>{validationError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {/* Section 1: Figure Identification */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
              <UserCheck size={14} /> Figure Identity
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={personNameId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Full Personal Name *
                </label>
                <input
                  ref={initialInputRef}
                  id={personNameId}
                  type="text"
                  required
                  placeholder="e.g. William J. Clinton"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label htmlFor={personSlugId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Person Slug / ID (Optional)
                </label>
                <input
                  id={personSlugId}
                  type="text"
                  placeholder="e.g. bill-clinton"
                  value={personId}
                  onChange={(e) => setPersonId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Capacity vs Official Role Questionnaire */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                <Building size={14} /> Capacity & Mandate Questionnaire
              </h3>
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <HelpCircle size={12} /> Distinguish office from event capacity
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={roleId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Official Public Office / Title (At Time of Event)
                </label>
                <input
                  id={roleId}
                  type="text"
                  placeholder="e.g. President of the United States"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label htmlFor={associationId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Event Capacity / Association *
                </label>
                <select
                  id={associationId}
                  value={association}
                  onChange={(e) => setAssociation(e.target.value)}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <optgroup label="Standard Historical Capacities">
                    {STANDARD_CAPACITIES.map((cap) => (
                      <option key={cap} value={cap}>
                        {cap}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Basic Associations">
                    <option value="participant">Participant</option>
                    <option value="attendee">Attendee</option>
                    <option value="host">Host</option>
                    <option value="interviewee">Interviewee</option>
                    <option value="moderator">Moderator</option>
                  </optgroup>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Attendance Mode & Remote Localization */}
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
              <Radio size={14} /> Attendance Mode & Localization
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor={attendanceModeId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Attendance Mode
                </label>
                <select
                  id={attendanceModeId}
                  value={attendanceMode}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (VALID_ATTENDANCE_MODES.has(value as AttendanceMode)) {
                      setAttendanceMode(value as AttendanceMode);
                    }
                  }}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="physical">Physical Presence (In-Person)</option>
                  <option value="remote-live">Remote Appearance (Live Video/Audio)</option>
                  <option value="remote-recorded">Pre-Recorded Statement</option>
                  <option value="telephone">Telephone Appearance</option>
                  <option value="written">Written Statement Read</option>
                  <option value="proxy">Official Proxy</option>
                </select>
              </div>

              <div>
                <label htmlFor={prominenceId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Prominence
                </label>
                <select
                  id={prominenceId}
                  value={prominence}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (VALID_PROMINENCES.has(value as ParticipantProminence)) {
                      setProminence(value as ParticipantProminence);
                    }
                  }}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="central">Central Figure (Primary Subject / Host)</option>
                  <option value="featured">Featured Guest / Keynote Speaker</option>
                  <option value="panelist">Panelist / Secondary Contributor</option>
                  <option value="participant">Standard Participant</option>
                  <option value="observer">Observer / Attendant / Witness</option>
                </select>
              </div>

              <div>
                <label htmlFor={confidenceId} className="block text-xs font-semibold text-slate-300 mb-1">
                  Evidentiary Confidence
                </label>
                <select
                  id={confidenceId}
                  value={presenceConfidence}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (VALID_CONFIDENCES.has(value as Confidence)) {
                      setPresenceConfidence(value as Confidence);
                    }
                  }}
                  className="w-full px-3 py-2 bg-[#070d12] border border-[#1e293b] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="limited">Limited (Uncorroborated / Default)</option>
                  <option value="moderate">Moderate (Corroborated secondary record)</option>
                  <option value="strong">Strong (Multiple press reports)</option>
                  <option value="confirmed">Confirmed (Official record / footage)</option>
                  <option value="disputed">Disputed (Contradictory evidence)</option>
                </select>
              </div>
            </div>

            {/* Remote Localization Sub-form */}
            {isRemote && (
              <div className="p-3 bg-sky-950/20 border border-sky-500/30 rounded-lg space-y-3 mt-2">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                  <Video size={14} /> Remote Origin Geolocation (Mandatory for Remote Appearances)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label htmlFor={remoteCityId} className="block text-[11px] text-slate-300 mb-1">
                      Origin City *
                    </label>
                    <input
                      id={remoteCityId}
                      type="text"
                      required={isRemote}
                      placeholder="e.g. Washington, D.C."
                      value={remoteCity}
                      onChange={(e) => setRemoteCity(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor={remoteCountryId} className="block text-[11px] text-slate-300 mb-1">
                      Origin Country *
                    </label>
                    <input
                      id={remoteCountryId}
                      type="text"
                      required={isRemote}
                      placeholder="e.g. United States"
                      value={remoteCountry}
                      onChange={(e) => setRemoteCountry(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor={remoteVenueId} className="block text-[11px] text-slate-300 mb-1">
                      Remote Studio / Venue
                    </label>
                    <input
                      id={remoteVenueId}
                      type="text"
                      placeholder="e.g. White House Briefing Room"
                      value={remoteVenue}
                      onChange={(e) => setRemoteVenue(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <label htmlFor={remoteLatitudeId} className="block text-[11px] text-slate-300 mb-1">
                      Origin Latitude * (-90 to 90)
                    </label>
                    <input
                      id={remoteLatitudeId}
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      required={isRemote}
                      placeholder="e.g. 38.8977"
                      value={remoteLatitude}
                      onChange={(e) => setRemoteLatitude(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs font-mono text-slate-100"
                    />
                  </div>

                  <div>
                    <label htmlFor={remoteLongitudeId} className="block text-[11px] text-slate-300 mb-1">
                      Origin Longitude * (-180 to 180)
                    </label>
                    <input
                      id={remoteLongitudeId}
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      required={isRemote}
                      placeholder="e.g. -77.0365"
                      value={remoteLongitude}
                      onChange={(e) => setRemoteLongitude(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs font-mono text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <label htmlFor={remoteConnectionTypeId} className="block text-[11px] text-slate-300 mb-1">
                      Connection Medium
                    </label>
                    <select
                      id={remoteConnectionTypeId}
                      value={remoteConnectionType}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (VALID_REMOTE_CONNECTION_TYPES.has(value as RemoteConnectionType)) {
                          setRemoteConnectionType(value as RemoteConnectionType);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs text-slate-100"
                    >
                      <option value="satellite-feed">Live Satellite Feed</option>
                      <option value="broadcast-link">Broadcast Pool Link</option>
                      <option value="video-link">Live Video Link</option>
                      <option value="zoom">Zoom / Conferencing Stream</option>
                      <option value="skype">Skype Video / Audio Call</option>
                      <option value="telephone">Telephone Line</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor={remoteOverlayTextId} className="block text-[11px] text-slate-300 mb-1">
                      On-Screen Overlay Text
                    </label>
                    <input
                      id={remoteOverlayTextId}
                      type="text"
                      placeholder='e.g. "Live via Satellite from Washington"'
                      value={remoteOverlayText}
                      onChange={(e) => setRemoteOverlayText(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#070d12] border border-slate-700 rounded text-xs text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id={centralFigureId}
                checked={isCentralFigure}
                onChange={(e) => setIsCentralFigure(e.target.checked)}
                className="rounded border-slate-700 text-sky-500 focus:ring-sky-500 h-4 w-4 bg-[#070d12]"
              />
              <label htmlFor={centralFigureId} className="text-xs text-slate-300 font-medium">
                Designate as Primary Subject / Central Figure of Event
              </label>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition shadow-lg shadow-sky-500/20 flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              Attach Participant
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
