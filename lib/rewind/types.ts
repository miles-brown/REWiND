export type Precision = "exact" | "exact-day" | "exact-minute" | "day" | "month" | "year" | "decade" | "range" | "unknown";
export type Verification = "verified" | "provisional" | "disputed";
export type Confidence = "confirmed" | "strong" | "moderate" | "limited" | "disputed";
export type LocationPrecision = "venue" | "city" | "country" | "unknown";
export type EventScope = "public" | "press" | "diplomatic" | "government" | "electoral" | "religious" | "media";

export type ClaimStatus =
  | "ESTABLISHED"
  | "STRONGLY SUPPORTED"
  | "SUPPORTED"
  | "PROVISIONAL"
  | "UNVERIFIED"
  | "DISPUTED"
  | "CONTRADICTED"
  | "DEMONSTRABLY FALSE"
  | "UNKNOWN";

export type EpistemicClass =
  | "observed fact"
  | "documented fact"
  | "derived/computed fact"
  | "attributed assertion"
  | "expert interpretation"
  | "editorial inference"
  | "opinion"
  | "allegation"
  | "disputed proposition"
  | "unknown";

export type AttendanceMode =
  | "physical"
  | "remote-live"
  | "remote-recorded"
  | "telephone"
  | "written"
  | "proxy";

export type RemoteConnectionType =
  | "video-link"
  | "skype"
  | "satellite-feed"
  | "telephone"
  | "zoom"
  | "broadcast-link";

export interface RemoteLocation {
  venueName?: string;
  city?: string;
  country?: string;
  latitude?: number | null;
  longitude?: number | null;
  label?: string; // e.g. "Live from Burbank", "Via satellite from Westminster"
  overlayText?: string; // on-screen overlay / lower-third: "Westminster", "London", "Burbank"
  connectionType?: RemoteConnectionType;
  visibleLocationNotes?: string;
  publicVisibility?: string;
}

export type ParticipantProminence =
  | "central"       // Central figure / primary protagonist / host / key interviewee
  | "featured"      // Featured guest / co-signatory / keynote speaker
  | "panelist"      // Panelist / secondary contributor
  | "participant"   // Standard participant
  | "observer";     // Observer / attendant / witness

export type ParticipantAssociation =
  | "interviewee"
  | "host"
  | "moderator"
  | "participant"
  | "contestant"
  | "expert-contributor"
  | "attendee"
  | "keynote-speaker"
  | "delegate"
  | "witness"
  | "presiding-officer"
  | "signatory"
  | "honoree"
  | "panelist"
  | "investigator"
  | "observer";

export interface Participant {
  personId: string;
  slug?: string;
  name: string;
  role?: string;                         // Official public title or office (e.g. "President of the United States", "London Borough of Lambeth Presiding Officer")
  association?: ParticipantAssociation | string; // Specific event participation capacity (e.g. "host", "interviewee", "contestant", "expert-contributor", "attendee")
  presenceConfidence?: Confidence;
  roleConfidence?: Confidence;
  capacityTitle?: string;
  attendanceMode?: AttendanceMode;
  isCentralFigure?: boolean;
  precedenceOrder?: number;
  prominence?: ParticipantProminence;
  remoteLocation?: RemoteLocation;
  latitude?: number | null;
  longitude?: number | null;
  coordinatePrecision?: string;
  fromMismatchedMerge?: boolean;
}

export const STANDARD_CAPACITIES = [
  // Media & Broadcast
  "Host / Anchor",
  "Co-Host",
  "Interviewee",
  "Correspondent / Reporter",
  "Panelist / Commentator",
  "Moderator",
  "Keynote Speaker",
  "Special Contributor",
  // Diplomatic & State
  "Head of State",
  "Head of Government",
  "Foreign Minister",
  "Special Envoy / Diplomat",
  "Ambassador",
  "Chief Negotiator",
  "Treaty Signatory",
  "Official Delegate",
  // Legal & Official
  "Presiding Judge",
  "Prosecutor / Counsel",
  "Defense Counsel",
  "Testifying Witness",
  "Deponent",
  "Investigator / Inspector",
  // Civil & Organizational
  "Organizer / Convener",
  "Chairperson",
  "Executive / Director",
  "Observer / Attendant",
] as const;

export type StandardCapacity = (typeof STANDARD_CAPACITIES)[number];

/**
 * Normalizes and bounds a participant capacity title to at most 100 characters.
 * Returns undefined when the input is null, empty, or whitespace-only.
 */
export function validateCapacityTitle(capacity?: string | null): string | undefined {
  if (!capacity) return undefined;
  const trimmed = capacity.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 100);
}

/**
 * Returns a new array of participants ordered by central figure status,
 * explicit numeric precedenceOrder, prominence rank, and alphabetical name tie-breaker.
 */
export function sortParticipantsByPrecedence(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => {
    // 1. Central figure flag
    if (Boolean(a.isCentralFigure) !== Boolean(b.isCentralFigure)) {
      return a.isCentralFigure ? -1 : 1;
    }
    // 2. Explicit precedenceOrder (lower numbers first: 1, 2, 3...)
    if (typeof a.precedenceOrder === "number" && typeof b.precedenceOrder === "number") {
      if (a.precedenceOrder !== b.precedenceOrder) {
        return a.precedenceOrder - b.precedenceOrder;
      }
    } else if (typeof a.precedenceOrder === "number") {
      return -1;
    } else if (typeof b.precedenceOrder === "number") {
      return 1;
    }
    // 3. Prominence rank
    const prominenceRank: Record<ParticipantProminence, number> = {
      central: 1,
      featured: 2,
      panelist: 3,
      participant: 4,
      observer: 5,
    };
    const rankA = a.prominence ? (prominenceRank[a.prominence] ?? 4) : 4;
    const rankB = b.prominence ? (prominenceRank[b.prominence] ?? 4) : 4;
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    // 4. Alphabetical tie-breaker
    return a.name.localeCompare(b.name);
  });
}

/**
 * Determines whether a participant joined an event remotely via live link,
 * telephone, prerecorded message, or documented remote location metadata.
 */
export function isRemoteParticipant(participant: Participant): boolean {
  return (
    participant.attendanceMode === "remote-live" ||
    participant.attendanceMode === "telephone" ||
    participant.attendanceMode === "remote-recorded" ||
    Boolean(participant.remoteLocation)
  );
}

/**
 * Formats a concise badge label for a remote participant based on attendance mode and origin.
 */
export function formatRemoteAppearanceLabel(
  participant: Pick<Participant, "attendanceMode" | "remoteLocation">
): string {
  const loc = participant.remoteLocation;
  if (loc?.label) return loc.label;
  if (loc?.city) {
    if (participant.attendanceMode === "remote-recorded") {
      return `Recorded from ${loc.city}`;
    }
    if (participant.attendanceMode === "telephone") {
      return `By telephone from ${loc.city}`;
    }
    return `Live from ${loc.city}`;
  }
  if (participant.attendanceMode === "remote-recorded") {
    return "Recorded Appearance";
  }
  if (participant.attendanceMode === "telephone") {
    return "Telephone Appearance";
  }
  return "Remote Appearance";
}

/**
 * Generates a grammatically precise evidentiary narrative sentence describing
 * a participant's capacity, attendance mode, remote origin, and main venue context.
 */
export function formatParticipantTimelineNarrative(
  participant: Participant,
  event: {
    eventName?: string | null;
    venueName?: string | null;
    city?: string | null;
    country?: string | null;
    mainVenueName?: string | null;
    mainCity?: string | null;
    mainCountry?: string | null;
  }
): string {
  const capacity = participant.capacityTitle || participant.association;
  const capacityClause = capacity ? ` as ${capacity}` : "";
  const isRemote = isRemoteParticipant(participant);

  if (isRemote) {
    const loc = participant.remoteLocation;
    const remotePlace = loc?.city
      ? loc.country
        ? `${loc.city}, ${loc.country}`
        : loc.city
      : loc?.label || [loc?.venueName, loc?.country].filter(Boolean).join(", ") || "remote location";
    const connectionNote = loc?.connectionType
      ? ` via ${loc.connectionType.replaceAll("-", " ")}`
      : "";
    const overlayNote = loc?.overlayText ? ` (on-screen overlay: "${loc.overlayText}")` : "";
    const mainVenue = event.mainVenueName || event.venueName;
    const mainCity = event.mainCity || event.city;
    const mainLoc = mainVenue && mainCity ? ` at ${mainVenue}, ${mainCity}` : mainVenue ? ` at ${mainVenue}` : "";

    const appearance =
      participant.attendanceMode === "remote-recorded"
        ? "in a recorded appearance from"
        : participant.attendanceMode === "telephone"
        ? "by telephone from"
        : "live from";

    return `Appeared remotely${capacityClause} ${appearance} ${remotePlace}${connectionNote}${overlayNote} during "${event.eventName || "event"}"${mainLoc}.`;
  }

  const venue = event.venueName ? ` at ${event.venueName}` : "";
  const location = [event.city, event.country].filter(Boolean).join(", ");
  const place = venue ? `${venue}${location ? `, ${location}` : ""}` : location ? ` (${location})` : "";
  return `Participated${capacityClause}${place} in "${event.eventName || "event"}".`;
}

export interface ClaimEvidenceRecord {
  id: string;
  claimId: string;
  sourceId: string;
  sourceTitle?: string;
  sourcePublisher?: string;
  sourceUrl?: string;
  evidenceForm: string;
  evidenceStrength?: string;
  directness?: "direct" | "inferential" | "unknown";
  citationLocator?: string;
  supportingExcerpt?: string;
  contradictsClaim: boolean;
}

export interface ClaimRecord {
  id: string;
  eventId?: string;
  subjectEntityType?: string;
  subjectEntityId?: string;
  claimType: string;
  statement: string;
  claimedTime?: string;
  claimedVenue?: string;
  sourceId?: string;
  confidence: string;
  claimStatus: ClaimStatus;
  epistemicClass: EpistemicClass;
  legalStatus?: string;
  isAttributedOnly: boolean;
  attributionSpeakerId?: string;
  supportingExcerpt?: string;
  contradictsClaimId?: string;
  contestationNotes?: string;
  evidence?: ClaimEvidenceRecord[];
}

export interface EventMedia {
  kind: string;
  label: string;
  url: string;
  timestamp?: string | null | undefined;
  embedUrl?: string | null | undefined;
  thumbnailUrl?: string | null | undefined;
  platform?: string | null | undefined;
  caption?: string | null | undefined;
  sourceId?: string | null | undefined;
  durationSeconds?: number | null | undefined;
}

export interface EventRecord {
  id: string;
  slug: string;
  eventName: string;
  /**
   * Machine-readable ISO-8601 formatted start date/timestamp string (e.g. 'YYYY-MM-DD', 'YYYY-MM-DDTHH:mm:ssZ', 'YYYY-MM', 'YYYY').
   * Guarantees unambiguous chronological sorting and machine readability across the platform.
   */
  startDate: string;
  /**
   * Machine-readable ISO-8601 formatted end date/timestamp string (optional).
   */
  endDate?: string | null;
  /**
   * Temporal resolution of the event start date (e.g. 'exact', 'day', 'month', 'year', 'exact-day').
   * Normalized with a sensible default ('exact-day') by the data mapping layer.
   */
  datePrecision?: Precision;
  timePrecision?: Precision;
  localStartTime?: string | null;
  localEndTime?: string | null;
  utcStartTime?: string | null;
  utcEndTime?: string | null;
  dayOfWeek?: string | null;
  timezone?: string | null;
  timezoneId?: string | null;
  utcOffsetSeconds?: number | null;
  timezoneAbbreviation?: string | null;
  dstObserved?: boolean | null;
  timezoneConfidence?: string | null;
  timeConversionMethod?: string | null;
  timeStandard?: string | null;
  durationSeconds?: number | null;
  durationPrecision?: string | null;
  durationBasis?: string | null;
  holidayApplicable?: boolean | null;
  holidayName?: string | null;
  holidayType?: string | null;
  holidayJurisdiction?: string | null;
  locationPrecision?: LocationPrecision;
  city: string;
  region?: string | null;
  country: string;
  venueName?: string | null;
  subvenue?: string | null;
  address?: string | null;
  addressId?: string | null;
  platform?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  summary: string;
  description?: string | null;
  verificationStatus: Verification;
  confidenceScore?: number;
  /**
   * Evaluated confidence tier for this event record.
   * Normalized by the data layer to 'confirmed', 'strong', 'moderate', or 'limited'.
   */
  confidence?: Confidence | null;
  scope?: EventScope;
  organisations?: string[];
  sourceIds: string[];
  participants: Participant[];
  /**
   * @deprecated Legacy categorization tags retained strictly for backward compatibility with historical registers.
   * Primary application features, search filters, and UI badges should consume canonical `eventTypes`.
   */
  categories?: string[] | undefined;
  /**
   * Canonical event taxonomy tags (e.g. 'diplomatic', 'press-conference', 'investigation').
   * Populated as the primary taxonomy by the data mapping layer.
   */
  eventTypes?: string[] | undefined;
  medium?: string[] | undefined;
  notes?: string | null;
  provenance?: string[] | undefined;
  reviewedAt?: string;
  sources?: SourceRecord[] | undefined;
  media?: EventMedia[] | undefined;
  conflictingClaims?: string[] | undefined;
  claims?: ClaimRecord[] | undefined;
  quotes?: {
    text: string;
    speaker: string;
    language: string;
    timestamp?: string | null;
  }[] | undefined;
  isTravelEvent?: boolean;
  travelMode?: string;
  transportMode?: string;
  flightIdentifier?: string;
  isDocumentedFlight?: boolean;
  flightCorridor?: string;
  departureAirportIata?: string;
  arrivalAirportIata?: string;
  originWaypoint?: TravelWaypoint;
  destinationWaypoint?: TravelWaypoint;
  originLocation?: TravelWaypoint;
  destinationLocation?: TravelWaypoint;
  waypoints?: TravelWaypoint[];
  routeCoordinates?: Array<[number, number]>;
  inferences?: TravelInference[];
  travelInferences?: TravelInference[];
  flightDetails?: FlightTravelMetadata;
  maritimeDetails?: MaritimeTravelMetadata;
  railDetails?: RailTravelMetadata;
  roadDetails?: RoadTravelMetadata;
  departureTimestamp?: string;
  arrivalTimestamp?: string;
  estimatedDurationMinutes?: number;
  legs?: JourneyLeg[];
  journeyLegs?: JourneyLeg[];
  stayId?: string;
  stayName?: string;
  activeStayLocation?: PersonStayRecord;
  isRemoteAttendance?: boolean;
  remoteLocationLabel?: string;
  mainVenueName?: string;
  mainCity?: string;
  mainCountry?: string;
  participantNarrative?: string;
  pointType?: "event" | "catalog-venue";
  eventCount?: number;
  supplementalLocationUnavailable?: boolean;
  locationIsFallback?: boolean;
  addressInheritedFromVenue?: boolean;
}

export type TravelInferenceType =
  | "flight_manifest"
  | "adsb_radar"
  | "ais_marine_radar"
  | "train_timetable"
  | "photo_metadata"
  | "eyewitness_account"
  | "social_media_post"
  | "official_schedule"
  | "customs_border_log"
  | "hotel_receipt"
  | "documentary_film"
  | "news_dispatch";

export interface TravelInference {
  id: string;
  inferenceType: TravelInferenceType;
  title: string;
  description: string;
  directness: "direct" | "inferential" | "circumstantial";
  confidence: Confidence;
  sourceId?: string;
  supportingExcerpt?: string;
  capturedAt?: string;
  mediaUrl?: string;
}

export type FlightCategory =
  | "scheduled"
  | "chartered"
  | "private-jet"
  | "government-state"
  | "military"
  | "commercial"
  | "air-taxi";

export type FlightClassification =
  | "presidential"
  | "diplomatic"
  | "military-transport"
  | "commercial-passenger"
  | "vip-private"
  | "cargo"
  | "unknown";

export type LegCertainty =
  | "documented_exact"
  | "inferred_likely"
  | "standard_protocol"
  | "provisional";

export type StayType =
  | "hotel"
  | "official_residence"
  | "private_home"
  | "diplomatic_guest_house"
  | "embassy"
  | "military_base"
  | "yacht_berth"
  | "temporary_quarters";

export interface TravelWaypoint {
  name: string;
  slug?: string;
  venueType?: "official_residence" | "helipad" | "airbase" | "airport" | "hotel" | "train_station" | "port" | "embassy" | "venue";
  city?: string;
  country?: string;
  iataCode?: string;
  icaoCode?: string;
  terminal?: string;
  latitude: number;
  longitude: number;
  arrivalTime?: string;
  departureTime?: string;
  stopType: "origin" | "destination" | "layover" | "fuel_stop" | "radar_fix" | "station_stop" | "port_call" | "checkpoint";
  notes?: string;
}

export interface FlightTravelMetadata {
  flightCategory?: FlightCategory;
  flightClassification?: FlightClassification;
  flightNumber?: string;
  callsign?: string;
  transponderHex?: string; // ICAO 24-bit Mode S transponder hex code (e.g. ADFDF8, 400892)
  aircraftManufacturer?: string; // e.g. Boeing, Gulfstream Aerospace, Bombardier, Airbus
  aircraftModel?: string; // e.g. 747-200B (VC-25A), Gulfstream G550, Boeing 727-23
  aircraftTypeIcao?: string; // e.g. B742, GLF5, B722, GL6T
  aircraftCode?: string;
  tailNumber?: string; // Aircraft registration / serial (e.g. 92-9000, N212JE, VP-BMS)
  serialNumberMsn?: string;
  operator?: string; // e.g. US Air Force 89th Airlift Wing, NetJets, British Airways
  airlineInfo?: string;
  departureAirportName?: string;
  departureAirportIata?: string;
  departureAirportIcao?: string;
  departureCity?: string;
  departureCountry?: string;
  departureTerminal?: string;
  arrivalAirportName?: string;
  arrivalAirportIata?: string;
  arrivalAirportIcao?: string;
  arrivalCity?: string;
  arrivalCountry?: string;
  arrivalTerminal?: string;
  coTravelers?: Array<{ personId?: string; name: string; role?: string; slug?: string }>;
  passengerManifestSource?: string;
  seatAssignment?: string;
  expectedDurationMinutes?: number;
  actualDurationMinutes?: number;
  cruisingAltitudeFeet?: number;
  cruiseSpeedKnots?: number;
  routeAirways?: string;
  radarTrackUrl?: string; // FlightRadar24 / ADS-B Exchange / FlightAware replay link
  identifyingMarkers?: string[];
  routeCoordinates?: Array<[number, number] | [number, number, number]>;
}

export interface MaritimeTravelMetadata {
  vesselName?: string;
  vesselType?: string;
  mmsi?: string;
  imoNumber?: string;
  flagState?: string;
  portOfDeparture?: string;
  portOfArrival?: string;
  coTravelers?: Array<{ personId?: string; name: string; role?: string; slug?: string }>;
  satelliteTrackUrl?: string;
  speedKnots?: number;
  routeCoordinates?: Array<[number, number]>;
}

export interface RailTravelMetadata {
  railOperator?: string;
  trainNumber?: string;
  lineName?: string;
  departureStation?: string;
  arrivalStation?: string;
  scheduledStops?: string[];
  classOfTravel?: string;
  routeCoordinates?: Array<[number, number]>;
}

export interface ConvoyMetadata {
  vehicleCount?: number;
  policeEscort?: boolean;
  motorcadeType?: "presidential_full" | "diplomatic_secure" | "executive_convoy" | "standard_transfer";
  armoredLimousine?: boolean;
  leadVehicle?: string;
  notes?: string;
}

export type VehicleClassification =
  | "executive_government"
  | "head_of_state_limousine"
  | "diplomatic_corps"
  | "police_escort"
  | "police_marked"
  | "police_unmarked"
  | "private_security_armored"
  | "private_personal"
  | "taxi_black_cab"
  | "taxi_yellow_cab"
  | "rideshare_uber"
  | "rideshare_lyft"
  | "rental"
  | "unmarked_surveillance"
  | "other";

export type OccupantRole =
  | "driven_passenger"
  | "driving"
  | "convoy_escort"
  | "occupant_unknown";

export interface DriverDetails {
  name?: string;
  organization?: string;
  role?: string;
}

export interface RoadTravelMetadata {
  make?: string;
  model?: string;
  modelYear?: number;
  vehicleModel?: string; // Backward compatibility alias
  color?: string;
  licensePlate?: string;
  registrationMark?: string; // Alias
  vehicleClassification?: VehicleClassification;
  occupantStatus?: OccupantRole;
  seatingPosition?: string;
  driverDetails?: DriverDetails;
  armoringLevel?: string;
  convoyType?: string;
  highwayRoute?: string;
  roadRouteName?: string;
  turnByTurnSummary?: string;
  checkpointsPassed?: string[];
  routeCoordinates?: Array<[number, number]>;
  gpsTrackUrl?: string;
  convoyDetails?: ConvoyMetadata;
}

export interface TrajectoryPoint {
  lng: number;
  lat: number;
  bearing: number;
  progress: number;
  altitudeMeters?: number;
  speedKmh?: number;
  timestamp?: string;
  label?: string;
  pitchAngle?: number;
  scale?: number;
}

/**
 * Represents a single sub-travel leg within a multi-leg composite journey.
 * (e.g. Residence -> Helipad -> Airbase -> Airport -> Hotel)
 */
export interface JourneyLeg {
  id: string;
  legIndex: number;
  legTitle: string;
  originVenue: TravelWaypoint;
  destinationVenue: TravelWaypoint;
  transportMode: string;
  certainty: LegCertainty;
  departureTime?: string;
  arrivalTime?: string;
  estimatedDurationMinutes?: number;
  distanceKm?: number;
  flightDetails?: FlightTravelMetadata;
  maritimeDetails?: MaritimeTravelMetadata;
  railDetails?: RailTravelMetadata;
  roadDetails?: RoadTravelMetadata;
  inferences?: TravelInference[];
  sourceIds?: string[];
}

/**
 * Represents a person's documented accommodation, official residence, or hotel stay.
 * Visualized on map journeys without polluting the chronological event stream as repetitive daily items.
 */
export interface PersonStayRecord {
  id: string;
  personId: string;
  venueName: string;
  stayName?: string;
  stayType: StayType;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  startDate: string; // ISO-8601
  endDate?: string | null;
  isBaseOfOperations?: boolean;
  isPrimaryResidence?: boolean;
  securityLevel?: string;
  notes?: string;
  sourceIds: string[];
}

export interface TravelEventRecord extends EventRecord {
  isTravelEvent: true;
  travelMode: string;
  originLocation: TravelWaypoint;
  destinationLocation: TravelWaypoint;
  waypoints?: TravelWaypoint[];
  routeCoordinates?: Array<[number, number]>;
  inferences?: TravelInference[];
  legs?: JourneyLeg[];
  activeStayLocation?: PersonStayRecord;
  flightDetails?: FlightTravelMetadata;
  maritimeDetails?: MaritimeTravelMetadata;
  railDetails?: RailTravelMetadata;
  roadDetails?: RoadTravelMetadata;
  departureTimestamp?: string;
  arrivalTimestamp?: string;
  estimatedDurationMinutes?: number;
}

export interface PersonEducation {
  id: string;
  personId: string;
  institution: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  qualification?: string;
  subject?: string;
  degree?: string;
  honours?: string;
  completedStatus: "completed" | "not completed" | "honorary" | "in progress";
  sourceId?: string;
}

export interface PersonCareer {
  id: string;
  personId: string;
  organisationName: string;
  positionTitle: string;
  occupationCategory?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  appointmentMethod?: string;
  predecessor?: string;
  successor?: string;
  notes?: string;
  isCurrent?: boolean;
  sourceId?: string;
}

export interface PersonAward {
  id: string;
  personId: string;
  awardName: string;
  awardingBody: string;
  category?: string;
  awardYear?: number;
  result: "winner" | "honouree" | "nominee" | "finalist";
  citationReason?: string;
  sourceId?: string;
}

export interface PersonWork {
  id: string;
  personId: string;
  workTitle: string;
  workType: string;
  releaseDate?: string;
  publisherOrVenue?: string;
  significanceNote?: string;
  sourceId?: string;
}

export interface PersonRecord {
  id: string;
  slug: string;
  name: string;
  canonicalName: string;
  displayName: string;
  description: string;
  aliases?: string[];
  fullBirthName?: string;
  birth?: string;
  death?: string;
  nationality?: string;
  citizenship?: string[];
  nationalIdentity?: string;
  ethnicity?: string;
  ancestry?: string;
  religion?: string;
  religiousDenomination?: string;
  religionStatus?: string;
  languages?: string[];
  classification: string;
  notabilityBasis?: string;
  inclusionBasis?: string[];
  inclusionRationale?: string;
  culturalImpactSummary?: string;
  achievements?: { id?: string; awardIds?: string[]; milestone: string; year?: number; evidence?: string }[];
  avatarUrl?: string;
  eventCount?: number;
  education?: PersonEducation[];
  career?: PersonCareer[];
  awards?: PersonAward[];
  works?: PersonWork[];
  stays?: PersonStayRecord[];
}

export type GeographicLevel = "country" | "city" | "venue" | "address" | "venue-area";

export interface VenueAreaNode {
  id: string;
  name: string;
  areaType: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface VenueNode {
  id: string;
  slug: string;
  citySlug?: string;
  name: string;
  venueType: string;
  city: string;
  country: string;
  countryCode: string;
  addressId?: string | null;
  streetAddress?: string | null;
  isMobileVessel?: boolean;
  homeBasePlaceId?: string | null;
  vesselType?: string | null; // aircraft, train, ship, motorcade, submarine
  callsignOrRegistration?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  venueAreas?: VenueAreaNode[];
  eventCount: number;
  eventIds?: string[];
  mergedPlaceIds?: string[];
  mergedVenueIds?: string[];
  mergedPlaceSlugs?: string[];
}

/**
 * Checks if a venue represents a mobile vehicle or airborne/maritime vessel.
 */
export function isMobileVenue(venue: Partial<VenueNode> | null | undefined): boolean {
  if (!venue) return false;
  if (venue.isMobileVessel) return true;
  const vt = (venue.vesselType || "").toLowerCase();
  return vt === "aircraft" || vt === "train" || vt === "ship" || vt === "motorcade" || vt === "submarine";
}

export interface AddressNode {
  id: string;
  slug: string;
  citySlug?: string;
  formattedAddress: string;
  streetNumber?: string | null;
  streetName?: string | null;
  district?: string | null;
  city: string;
  country: string;
  countryCode: string;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  venuesLocatedHere: string[];
  addressIds?: string[];
  eventIds?: string[];
  eventCount: number;
}

export interface CityNode {
  id: string;
  slug: string;
  name: string;
  country: string;
  countryCode: string;
  latitude?: number | null;
  longitude?: number | null;
  venueCount: number;
  addressCount: number;
  eventIds?: string[];
  eventCount: number;
}

export interface CountryNode {
  id: string;
  slug: string;
  name: string;
  code: string;
  flag?: string;
  cityCount: number;
  venueCount: number;
  addressCount: number;
  eventIds?: string[];
  eventCount: number;
}

export interface GeographicHierarchySummary {
  totalCountries: number;
  totalCities: number;
  totalVenues: number;
  totalAddresses: number;
  totalEvents: number;
  isIncomplete?: boolean;
  error?: string | null;
}

export interface GeographicHierarchyTree {
  countries: Array<CountryNode & {
    cities: Array<CityNode & {
      venues: VenueNode[];
      addresses: AddressNode[];
    }>;
  }>;
  allCountries: CountryNode[];
  allCities: CityNode[];
  allVenues: VenueNode[];
  allAddresses: AddressNode[];
  summary: GeographicHierarchySummary;
  error?: string | null;
}

export interface PlaceRecord {
  id: string;
  slug: string;
  venue: string;
  city: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
  placeType: string;
  sourceTable?: "places" | "venues";
  addressId?: string | null;
  addressIds?: string[];
  addressLatitude?: number | null;
  addressLongitude?: number | null;
  streetAddress?: string | null;
  isMobileVessel?: boolean;
  vesselType?: VenueNode["vesselType"];
  homeBasePlaceId?: string | null;
  geographicLevel?: GeographicLevel;
  venueAreas?: VenueAreaNode[];
  eventCount?: number;
  geojsonBoundary?: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  } | null;
}

export interface SourceRecord {
  id: string;
  title: string;
  publisher: string;
  url?: string;
  archiveUrl?: string;
  author?: string;
  sourceType: string;
  classification: "primary" | "secondary";
  sourceLevel?: "primary" | "near-primary" | "secondary" | "tertiary" | "discovery-only";
  tier?: string;
  publicationDate?: string;
  accessedDate?: string;
  language?: string;
  trustScore?: number;
  independenceStatus?: "independent" | "partially independent" | "syndicated" | "derived from another source" | "same organisation" | "official self-report" | "unknown";
  derivedFromSourceId?: string;
  sourceQuality?: string;
}

export interface QuoteRecord {
  id: string;
  eventId: string;
  eventSlug?: string;
  speakerId: string;
  speakerName?: string;
  quote: string;
  context?: string;
  language?: string;
  sourceId?: string;
  timestampInMedia?: string;
  eventTitle?: string;
  eventDate?: string;
}

export interface PaginatedResult<T> {
  data: T[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  error: string | null;
}

export interface EventFilters {
  page?: number;
  limit?: number;
  search?: string;
  year?: string;
  personSlug?: string;
  placeSlug?: string;
  country?: string;
  city?: string;
  placeId?: string;
  venueId?: string;
  addressIds?: string[];
  legacyAddressQuery?: {
    streetAddress: string;
    city?: string;
    country?: string;
  };
  verification?: string;
  category?: string;
  sortOrder?: "asc" | "desc";
}

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle?: string;
  type: "event" | "person" | "place" | "source" | "quote";
  url: string;
  date?: string;
  badge?: string;
}

export interface ApiErrorResponse {
  success?: false;
  error: string;
  message?: string;
  code?: string;
  details?: unknown;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data?: T;
  message?: string;
}

export interface RelationshipItem {
  id: string;
  source: string;
  target: string;
  sourceName: string;
  targetName: string;
  sharedEventsCount: number;
  latestEventDate?: string;
  types: string[];
}

export interface PairwiseRelationshipData {
  personA: PersonRecord;
  personB: PersonRecord;
  sharedEvents: EventRecord[];
}

