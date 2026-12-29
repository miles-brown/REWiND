"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Globe,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker as MapLibreMarker, StyleSpecification } from "maplibre-gl";
import type { EventRecord, TrajectoryPoint } from "@/lib/rewind";
import { resolveJourneyTransport, type JourneyTransport } from "@/lib/rewind/transport";
import { resolveFlightCorridorTrajectory, resolveRouteTrajectory } from "@/lib/rewind/travel";
import { isAirTransport, fetchTransitRoute } from "@/lib/rewind/routing";

// Standard equirectangular projection helper for SVG fallback mode
function project(lat: number, lon: number) {
  return {
    x: ((lon + 180) / 360) * 100,
    y: ((90 - lat) / 180) * 100,
  };
}

/**
 * Computes deterministic pixel offsets [dx, dy] for coincident map pins sharing
 * identical coordinates so each co-located venue remains independently clickable.
 */
export function computeCoincidentPinOffset(
  index: number,
  total: number,
  spreadPx = 22
): [number, number] {
  if (total <= 1 || index < 0) return [0, 0];
  if (total === 2) {
    return index === 0 ? [-spreadPx, 0] : [spreadPx, 0];
  }
  const angle = (2 * Math.PI * index) / total - Math.PI / 2;
  return [
    Math.round(Math.cos(angle) * spreadPx),
    Math.round(Math.sin(angle) * spreadPx),
  ];
}

function isWebGLAvailable() {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
const CARTO_API_KEY =
  process.env.NEXT_PUBLIC_CARTO_API_KEY ||
  process.env.NEXT_PUBLIC_CARTO_BASEMAPS_API_KEY ||
  "";

// Module-level cache for known-missing vehicle asset URLs to avoid duplicate onerror triggers
const failedVehicleAssets = new Set<string>();

// 1. Fallback raster tile style specification for Geopolitical Voyager (natural blue oceans & clear labels)
const FALLBACK_RASTER_VOYAGER_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "carto-voyager-raster": {
      type: "raster",
      tiles: [
        CARTO_API_KEY
          ? `https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors, © CARTO",
    },
  },
  layers: [
    {
      id: "carto-voyager-base",
      type: "raster",
      source: "carto-voyager-raster",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

// 2. Fallback raster tile style specification for Dark Matter basemap (obsidian dark)
const FALLBACK_RASTER_DARK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "carto-dark-raster": {
      type: "raster",
      tiles: [
        CARTO_API_KEY
          ? `https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        CARTO_API_KEY
          ? `https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png?key=${CARTO_API_KEY}`
          : "https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors, © CARTO",
    },
  },
  layers: [
    {
      id: "carto-dark-base",
      type: "raster",
      source: "carto-dark-raster",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

// 3. Fallback high-resolution Satellite Imagery style specification
const FALLBACK_RASTER_SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "satellite-raster": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "© Esri, Maxar, Earthstar Geographics, USDA, USGS, AeroGRID, IGN, and the GIS User Community",
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "satellite-base",
      type: "raster",
      source: "satellite-raster",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

// Primary Geopolitical Voyager Style (vector or fallback raster)
const CARTO_VOYAGER_STYLE =
  process.env.NEXT_PUBLIC_MAPBOX_VOYAGER_STYLE ||
  process.env.NEXT_PUBLIC_MAPBOX_STREETS_STYLE ||
  (MAPBOX_TOKEN
    ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token=${MAPBOX_TOKEN}`
    : CARTO_API_KEY
      ? `https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json?key=${CARTO_API_KEY}`
      : "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json");

// Primary Dark Matter Style (vector or fallback raster)
const MAPBOX_DARK_STYLE =
  process.env.NEXT_PUBLIC_MAPBOX_DARK_STYLE ||
  (MAPBOX_TOKEN
    ? `https://api.mapbox.com/styles/v1/mapbox/dark-v11?access_token=${MAPBOX_TOKEN}`
    : CARTO_API_KEY
      ? `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json?key=${CARTO_API_KEY}`
      : "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json");

// Primary Satellite Style (Mapbox or high-res Esri satellite raster)
const MAPBOX_SATELLITE_STYLE =
  process.env.NEXT_PUBLIC_MAPBOX_SATELLITE_STYLE ||
  (MAPBOX_TOKEN
    ? `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12?access_token=${MAPBOX_TOKEN}`
    : "satellite-raster");

function getVehicleAssetPath(iconName: string, mode: string): string {
  const norm = (iconName || mode || "").toLowerCase();
  if (
    norm === "plane" ||
    norm === "jet" ||
    norm === "flight" ||
    norm === "airplane" ||
    norm === "air-force-one" ||
    norm === "private-jet"
  ) {
    return "/assets/vehicles/airplane.svg";
  }
  if (norm === "helicopter") {
    return "/assets/vehicles/helicopter.svg";
  }
  if (norm === "ship" || norm === "boat") {
    return "/assets/vehicles/boat.svg";
  }
  if (norm === "train" || norm === "rail") {
    return "/assets/vehicles/train.svg";
  }
  if (norm === "bus") {
    return "/assets/vehicles/bus.svg";
  }
  if (norm === "walking") {
    return "/assets/vehicles/walking.svg";
  }
  if (norm.includes("motorcade")) {
    return "/assets/vehicles/motorcade.svg";
  }
  if (norm.includes("convoy")) {
    return "/assets/vehicles/police-convoy.svg";
  }
  return "/assets/vehicles/car.svg";
}

/**
 * Returns distinct cinematic camera parameters (pitch, bearing, duration)
 * tailored for each specific basemap theme and transit modality.
 */
function getThemeCameraSettings(
  theme: "geopolitical" | "dark" | "satellite",
  isAir: boolean,
  bearing: number = 0
): { pitch: number; bearing: number; duration: number } {
  if (theme === "satellite") {
    // Cinematic 3D chase camera angle showcasing earth horizon, photorealistic terrain, and mountains
    return {
      pitch: isAir ? 58 : 50,
      bearing: isAir ? (bearing ? (bearing + 18) % 360 : 25) : 15,
      duration: 1200,
    };
  }
  if (theme === "dark") {
    // Isometric surveillance perspective highlighting glowing neon vectors against pitch-black terrain
    return {
      pitch: isAir ? 52 : 44,
      bearing: 18,
      duration: 1000,
    };
  }
  // Geopolitical: Strategic North-up perspective for crisp border, territorial, and label legibility
  return {
    pitch: isAir ? 46 : 36,
    bearing: 0,
    duration: 1000,
  };
}

function normalizeMapLongitude(rawLng: number): number {
  const wrapped = ((((rawLng + 180) % 360) + 360) % 360) - 180;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

function fitCatalogBounds(
  map: MapLibreMap,
  pts: EventRecord[],
  theme: "geopolitical" | "satellite" | "dark",
  duration: number
) {
  const valid = pts.filter((p) => p.longitude != null && p.latitude != null);
  if (valid.length === 0) return;

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  const normalizedLngs: number[] = [];
  for (const p of valid) {
    const rawLng = p.longitude as number;
    const lng = ((((rawLng + 180) % 360) + 360) % 360) - 180;
    const lat = p.latitude as number;
    normalizedLngs.push(lng);
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  // Choose the smallest wrapped longitude interval so clusters crossing the antimeridian
  // (e.g. 179° and -179°) frame locally instead of spanning ~358°.
  let fitMinLng = minLng;
  let fitMaxLng = maxLng;
  if (normalizedLngs.length >= 2) {
    normalizedLngs.sort((a, b) => a - b);
    let largestGap = -1;
    let gapWestIdx = 0;
    for (let i = 0; i < normalizedLngs.length; i++) {
      const next = i + 1 < normalizedLngs.length
        ? normalizedLngs[i + 1]
        : normalizedLngs[0] + 360;
      const gap = next - normalizedLngs[i];
      if (gap > largestGap) {
        largestGap = gap;
        gapWestIdx = i;
      }
    }
    const wrappedSpan = 360 - largestGap;
    if (wrappedSpan < maxLng - minLng - 1e-9) {
      fitMinLng = normalizedLngs[(gapWestIdx + 1) % normalizedLngs.length];
      fitMaxLng = fitMinLng + wrappedSpan;
    }
  }

  const maxZoom = theme === "satellite" ? 13.0 : 11.5;
  try {
    if (fitMinLng === fitMaxLng && minLat === maxLat) {
      if (duration === 0) {
        map.jumpTo({ center: [fitMinLng, minLat], zoom: maxZoom });
      } else {
        map.flyTo({ center: [fitMinLng, minLat], zoom: maxZoom, duration });
      }
      return;
    }

    map.fitBounds(
      [
        [fitMinLng, minLat],
        [fitMaxLng, maxLat],
      ],
      {
        padding: 56,
        maxZoom,
        duration,
      }
    );
  } catch {
    // Ignore transient camera errors while map style/layout initializes
  }
}

function syncMapTrajectories(
  map: MapLibreMap,
  allPoints: EventRecord[],
  activeIdx: number,
  theme: "geopolitical" | "satellite" | "dark",
  disableJourneys: boolean = false
) {
  if (!map.isStyleLoaded()) return;

  const validPoints = disableJourneys
    ? []
    : allPoints.filter(
        (p): p is typeof p & { longitude: number; latitude: number } =>
          p.longitude != null && p.latitude != null
      );

  const pastPoints = validPoints.slice(0, Math.max(0, activeIdx));
  const futurePoints = validPoints.slice(Math.max(0, activeIdx));

  const pastCoords = pastPoints.length >= 2 ? pastPoints.map((p) => [p.longitude, p.latitude]) : [];
  const futureCoords = futurePoints.length >= 2 ? futurePoints.map((p) => [p.longitude, p.latitude]) : [];

  const pastColor =
    theme === "satellite" ? "#0284c7" : theme === "geopolitical" ? "#94a3b8" : "#475569";
  const futureColor =
    theme === "satellite" ? "#1e293b" : theme === "geopolitical" ? "#cbd5e1" : "#334155";

  // 1. Past Trajectory Layer (Darkened / Dimmed trail of historical stops)
  const pastSource = map.getSource("trajectories-past") as GeoJSONSource | undefined;
  if (pastSource && "setData" in pastSource) {
    pastSource.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: pastCoords },
    });
  } else if (!pastSource) {
    map.addSource("trajectories-past", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: pastCoords },
      },
    });
  }

  if (map.getSource("trajectories-past") && !map.getLayer("trajectory-past-line")) {
    map.addLayer({
      id: "trajectory-past-line",
      type: "line",
      source: "trajectories-past",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": pastColor,
        "line-width": 2.5,
        "line-opacity": theme === "satellite" ? 0.6 : 0.5,
        "line-dasharray": [2, 2],
      },
    });
  } else if (map.getLayer("trajectory-past-line")) {
    map.setPaintProperty("trajectory-past-line", "line-color", pastColor);
    map.setPaintProperty("trajectory-past-line", "line-opacity", theme === "satellite" ? 0.6 : 0.5);
  }

  // 2. Future Trajectory Layer (Subtle unreached timeline stops)
  const futureSource = map.getSource("trajectories-future") as GeoJSONSource | undefined;
  if (futureSource && "setData" in futureSource) {
    futureSource.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: futureCoords },
    });
  } else if (!futureSource) {
    map.addSource("trajectories-future", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: futureCoords },
      },
    });
  }

  if (map.getSource("trajectories-future") && !map.getLayer("trajectory-future-line")) {
    map.addLayer({
      id: "trajectory-future-line",
      type: "line",
      source: "trajectories-future",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": futureColor,
        "line-width": 1.8,
        "line-opacity": theme === "satellite" ? 0.35 : 0.25,
        "line-dasharray": [1, 2],
      },
    });
  } else if (map.getLayer("trajectory-future-line")) {
    map.setPaintProperty("trajectory-future-line", "line-color", futureColor);
    map.setPaintProperty("trajectory-future-line", "line-opacity", theme === "satellite" ? 0.35 : 0.25);
  }

  // 3. Overall Trajectories compatibility source and layer
  const lineCoordinates = validPoints.length >= 2 ? validPoints.map((p) => [p.longitude, p.latitude]) : [];
  const existingSource = map.getSource("trajectories") as GeoJSONSource | undefined;

  if (existingSource && "setData" in existingSource) {
    existingSource.setData({
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: lineCoordinates,
      },
    });
  } else if (!existingSource) {
    map.addSource("trajectories", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: lineCoordinates,
        },
      },
    });
  }

  const trajectoryColor =
    theme === "satellite"
      ? "#38bdf8"
      : theme === "geopolitical"
      ? "#2563eb"
      : "#fbbf24";

  if (map.getSource("trajectories") && !map.getLayer("trajectory-line")) {
    map.addLayer({
      id: "trajectory-line",
      type: "line",
      source: "trajectories",
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": trajectoryColor,
        "line-width": 2.5,
        "line-opacity": 0.95,
        "line-dasharray": [2, 1],
      },
    });
  } else if (map.getLayer("trajectory-line")) {
    map.setPaintProperty("trajectory-line", "line-color", trajectoryColor);
  }
}

function updateActiveLegRoute(
  map: MapLibreMap,
  curvePoints: Array<{ lng: number; lat: number }>,
  mode: string,
  progressIndex?: number
) {
  if (!map.isStyleLoaded()) return;
  const fullLineCoords = curvePoints.map((p) => [p.lng, p.lat]);
  const isAir = isAirTransport(mode);

  // Progressive coordinates up to current animation point (air and ground)
  const activeCoords =
    typeof progressIndex === "number" && progressIndex >= 0
      ? fullLineCoords.slice(0, Math.max(progressIndex + 1, 2))
      : fullLineCoords;

  let color = "#38bdf8"; // vibrant cyan for standard flight / air
  let glowColor = color;

  if (mode === "air-force-one") {
    color = "#38bdf8"; // electric cyan core
    glowColor = "#818cf8"; // luminous ultraviolet halo for presidential VIP flight
  } else if (mode === "car" || mode === "bus" || mode === "motorcade" || mode === "police-convoy") {
    color = "#f59e0b"; // gold/amber for road/convoy
    glowColor = "#f59e0b";
  } else if (mode === "boat" || mode === "ship") {
    color = "#06b6d4"; // deep cyan / seafoam for maritime wake
    glowColor = "#06b6d4";
  } else if (mode === "train") {
    color = "#c084fc"; // purple for rail
    glowColor = "#c084fc";
  } else if (mode === "helicopter") {
    color = "#34d399"; // emerald for helicopter
    glowColor = "#34d399";
  }

  // 1. Planned background network guide layer
  const plannedSource = map.getSource("active-leg-planned") as GeoJSONSource | undefined;
  if (plannedSource && "setData" in plannedSource) {
    plannedSource.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: fullLineCoords },
    });
  } else if (!plannedSource && fullLineCoords.length >= 2) {
    map.addSource("active-leg-planned", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: fullLineCoords },
      },
    });
  }

  if (map.getSource("active-leg-planned") && !map.getLayer("active-leg-planned-line")) {
    map.addLayer({
      id: "active-leg-planned-line",
      type: "line",
      source: "active-leg-planned",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": color,
        "line-width": isAir ? 2.5 : 3.0,
        "line-opacity": isAir ? 0.35 : 0.25,
        "line-dasharray": isAir ? [2, 2] : [1, 0],
      },
    });
  } else if (map.getLayer("active-leg-planned-line")) {
    map.setPaintProperty("active-leg-planned-line", "line-color", color);
    map.setPaintProperty("active-leg-planned-line", "line-width", isAir ? 2.5 : 3.0);
    map.setPaintProperty("active-leg-planned-line", "line-opacity", isAir ? 0.35 : 0.25);
    map.setPaintProperty("active-leg-planned-line", "line-dasharray", isAir ? [2, 2] : [1, 0]);
  }

  // 2. Active Pulsating Contrail Glow Underlay Layer
  const glowSource = map.getSource("active-leg-glow") as GeoJSONSource | undefined;
  if (glowSource && "setData" in glowSource) {
    glowSource.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: activeCoords },
    });
  } else if (!glowSource && activeCoords.length >= 2) {
    map.addSource("active-leg-glow", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: activeCoords },
      },
    });
  }

  if (map.getSource("active-leg-glow") && !map.getLayer("active-leg-glow-line")) {
    map.addLayer({
      id: "active-leg-glow-line",
      type: "line",
      source: "active-leg-glow",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": glowColor,
        "line-width": isAir ? 15.0 : 10.0,
        "line-opacity": isAir ? 0.6 : 0.45,
        "line-blur": isAir ? 6.0 : 5.0,
      },
    });
  } else if (map.getLayer("active-leg-glow-line")) {
    map.setPaintProperty("active-leg-glow-line", "line-color", glowColor);
    map.setPaintProperty("active-leg-glow-line", "line-width", isAir ? 15.0 : 10.0);
    map.setPaintProperty("active-leg-glow-line", "line-opacity", isAir ? 0.6 : 0.45);
    map.setPaintProperty("active-leg-glow-line", "line-blur", isAir ? 6.0 : 5.0);
  }

  // 3. Active solid drawn path layer
  const existingSource = map.getSource("active-leg-route") as GeoJSONSource | undefined;

  if (existingSource && "setData" in existingSource) {
    existingSource.setData({
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: activeCoords,
      },
    });
  } else if (!existingSource && activeCoords.length >= 2) {
    map.addSource("active-leg-route", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: activeCoords,
        },
      },
    });
  }

  if (map.getSource("active-leg-route") && !map.getLayer("active-leg-line")) {
    map.addLayer({
      id: "active-leg-line",
      type: "line",
      source: "active-leg-route",
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": color,
        "line-width": isAir ? 4.5 : 5.0,
        "line-opacity": 1.0,
      },
    });
  } else if (map.getLayer("active-leg-line")) {
    map.setPaintProperty("active-leg-line", "line-color", color);
    map.setPaintProperty("active-leg-line", "line-width", isAir ? 4.5 : 5.0);
  }
}

/**
 * MapGraphic Props
 *
 * @property events - List of event records with coordinates to plot on the map.
 * @property allEvents - Optional superset of events for historical context.
 * @property currentIndex - Active index within chronological playback.
 * @property selected - Optional ID of the currently selected event.
 * @property onSelect - Callback when an event marker or pin is clicked.
 * @property disableJourneys - Forensic display guardrail. Defaults strictly to `false`.
 *   When `false` (default): Renders sequential contrails, flight arcs, great-circle trajectories,
 *   and telemetry HUDs representing an entity's physical movements across time.
 *   When `true`: Suppresses all transit paths, routing engines, and vehicle animations.
 *   MUST ONLY be set to `true` in static spatial catalogs (such as `PlacesExplorer`) where points
 *   represent unrelated institutional venues/facilities across different jurisdictions rather than
 *   a chronological travel itinerary. Suppressing journeys in biographical or comparative timelines
 *   is strictly prohibited.
 */
export interface MapVenuePoint {
  id: string;
  slug: string;
  name: string;
  city: string;
  country: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  venueType?: string;
  eventCount?: number;
}

const EMPTY_EVENTS: EventRecord[] = [];
const EMPTY_VENUES: MapVenuePoint[] = [];

export interface MapGraphicProps {
  events?: EventRecord[];
  allEvents?: EventRecord[];
  venues?: MapVenuePoint[];
  mode?: "chronology" | "venues";
  currentIndex?: number;
  selected?: string;
  onSelect?: (id: string) => void;
  disableJourneys?: boolean;
  visible?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

export function buildMapPinAriaLabel(opts: {
  rep: EventRecord;
  clusterCount: number;
  catalogRecordCount?: number;
  isSelected: boolean;
  disableJourneys: boolean;
}): string {
  const { rep, clusterCount, catalogRecordCount, isSelected, disableJourneys } = opts;
  if (disableJourneys || rep.pointType === "catalog-venue") {
    const resolvedCount = catalogRecordCount ?? rep.eventCount;
    const countLabel =
      resolvedCount != null
        ? ` (${resolvedCount} documented record${resolvedCount === 1 ? "" : "s"})`
        : "";
    const addressPart = rep.address && rep.address.trim() ? `, ${rep.address.trim()}` : "";
    return `${isSelected ? "Selected venue: " : "Venue: "}${rep.eventName}${addressPart}, ${rep.city}, ${rep.country}${countLabel}`;
  }
  const countLabel = ` (${clusterCount} documented record${clusterCount > 1 ? "s" : ""})`;
  return `${isSelected ? "Active stop: " : ""}${rep.eventName}, ${
    rep.venueName ? `Venue: ${rep.venueName}, ` : ""
  }${rep.city}, ${rep.country}${countLabel}`;
}

export function MapGraphic({
  events = EMPTY_EVENTS,
  allEvents,
  venues = EMPTY_VENUES,
  mode = "chronology",
  currentIndex,
  selected,
  onSelect,
  disableJourneys: disableJourneysProp = false,
  visible = true,
  onExpandedChange,
}: MapGraphicProps) {
  const isVenueMode = mode === "venues";
  const disableJourneys = disableJourneysProp || isVenueMode;
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<MapLibreMarker[]>([]);
  const markerEntriesRef = useRef<
    Map<string, { marker: MapLibreMarker; el: HTMLButtonElement; onActivate: () => void }>
  >(new Map());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  const animFrameRef = useRef<number | null>(null);
  const activeLegRouteRef = useRef<{ curvePoints: Array<{ lng: number; lat: number }>; mode: string } | null>(null);
  const [webGlSupported, setWebGlSupported] = useState<boolean>(false);
  const [mapMode, setMapMode] = useState<"webgl" | "svg">("svg");
  // Default to geopolitical theme for natural blue oceans and crisp political features
  const [mapTheme, setMapTheme] = useState<"geopolitical" | "dark" | "satellite">("geopolitical");
  const [mapLoaded, setMapLoaded] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hudExpanded, setHudExpanded] = useState(true);
  const telemetryAltRef = useRef<HTMLSpanElement | null>(null);
  const telemetryProgressRef = useRef<HTMLSpanElement | null>(null);
  const telemetryLiveRef = useRef<HTMLDivElement | null>(null);
  const telemetryStateRef = useRef<{ alt: string; progress: string; announcement: string }>({
    alt: "Ground Surface",
    progress: "0%",
    announcement: "",
  });

  const getInitialTelemetryAlt = useCallback((mode: string) => {
    return isAirTransport(mode)
      ? (mode === "helicopter" ? "1,500 m (FL050)" : "11,500 m (FL370)")
      : "Ground Surface";
  }, []);

  const setTelemetryValues = useCallback(
    (altText: string, progressText: string, announceMilestone = false) => {
      const nextAnnouncement = announceMilestone
        ? `Transit telemetry: ${altText}, progress ${progressText}`
        : telemetryStateRef.current.announcement;
      telemetryStateRef.current = {
        alt: altText,
        progress: progressText,
        announcement: nextAnnouncement,
      };
      if (telemetryAltRef.current) {
        telemetryAltRef.current.textContent = altText;
      }
      if (telemetryProgressRef.current) {
        telemetryProgressRef.current.textContent = progressText;
      }
      if (announceMilestone && telemetryLiveRef.current) {
        telemetryLiveRef.current.textContent = nextAnnouncement;
      }
    },
    []
  );

  const finalizeArrivalTelemetry = useCallback(
    (isAir: boolean) => {
      setTelemetryValues(isAir ? "Touchdown" : "Arrived", "100% · Arrived", true);
    },
    [setTelemetryValues]
  );

  // Mount-only detection of WebGL to ensure consistent SSR and client hydration
  useEffect(() => {
    const handle = requestAnimationFrame(() => {
      const supported = isWebGLAvailable();
      if (supported) {
        setWebGlSupported(true);
        setMapMode("webgl");
      }
    });
    return () => cancelAnimationFrame(handle);
  }, []);

  // Convert static venue catalog entries into catalog-venue points without fabricating dates
  const venuePoints = useMemo<EventRecord[]>(() => {
    if (!isVenueMode) return EMPTY_EVENTS;
    return venues
      .filter((v) => Number.isFinite(v.latitude) && Number.isFinite(v.longitude))
      .map((v) => ({
        id: v.id,
        slug: v.slug,
        eventName: v.name,
        startDate: "",
        city: v.city,
        country: v.country,
        venueName: v.name,
        address: v.address ?? null,
        latitude: v.latitude,
        longitude: v.longitude,
        summary: v.address
          ? `${v.name} · ${v.address}, ${v.city}`
          : `${v.name} situated in ${v.city}, ${v.country}`,
        verificationStatus: "provisional",
        confidence: "limited",
        pointType: "catalog-venue",
        sourceIds: [],
        participants: [],
        ...(v.eventCount != null ? { eventCount: v.eventCount } : {}),
      }));
  }, [isVenueMode, venues]);

  // All valid points across the subject's entire documented life (or static venue catalog)
  const points = useMemo(() => {
    if (isVenueMode) return venuePoints;
    return (allEvents && allEvents.length > 0 ? allEvents : events).filter(
      (e) => e.latitude != null && e.longitude != null
    );
  }, [isVenueMode, venuePoints, allEvents, events]);

  // Chronological points reached up to the active timeline index
  const chronologicalPoints = useMemo(() => {
    if (isVenueMode) return EMPTY_EVENTS;
    return events.filter((e) => e.latitude != null && e.longitude != null);
  }, [isVenueMode, events]);

  const coords = useMemo(
    () => points.map((e) => ({ ...project(e.latitude!, e.longitude!), e })),
    [points]
  );

  const isCatalogMode = useMemo(
    () =>
      disableJourneys ||
      (points.length > 0 && points.every((p) => p.pointType === "catalog-venue")),
    [disableJourneys, points]
  );

  const fallbackAttemptedRef = useRef(false);
  const selectedEvent = useMemo(() => {
    if (selected) {
      const found = points.find((p) => p.id === selected || p.slug === selected);
      if (found) return found;
    }
    if (isCatalogMode && points.length > 1) {
      return null;
    }
    return chronologicalPoints[chronologicalPoints.length - 1] || points[points.length - 1] || null;
  }, [points, chronologicalPoints, selected, isCatalogMode]);

  const selectedIndex = useMemo(() => {
    if (!chronologicalPoints.length) return -1;
    if (selected) {
      const idx = chronologicalPoints.findIndex((p) => p.id === selected || p.slug === selected);
      if (idx !== -1) return idx;
    }
    if (typeof currentIndex === "number" && currentIndex >= 0) {
      const target = (allEvents && allEvents[currentIndex]) || events[currentIndex];
      if (target) {
        const idx = chronologicalPoints.findIndex((p) => p.id === target.id || p.slug === target.slug);
        if (idx !== -1) return idx;
      }
      return Math.min(currentIndex, chronologicalPoints.length - 1);
    }
    return chronologicalPoints.length - 1;
  }, [allEvents, events, chronologicalPoints, selected, currentIndex]);

  const prevEvent = selectedIndex > 0 ? chronologicalPoints[selectedIndex - 1] : null;
  const currEvent = selectedIndex >= 0 ? chronologicalPoints[selectedIndex] : null;

  const activeJourney = useMemo((): JourneyTransport => {
    if (disableJourneys) {
      return {
        mode: "local",
        label: "Direct",
        iconName: "car",
        emoji: "📍",
        distanceKm: 0,
        formattedDistance: "0 km",
        originCity: currEvent?.city || "",
        destinationCity: currEvent?.city || "",
        bearing: 0,
        isJourney: false,
        description: currEvent ? (currEvent.venueName || currEvent.city || "") : "",
        isDocumentedFlight: false,
        formattedDuration: undefined,
        flightIdentifier: undefined,
      };
    }
    return resolveJourneyTransport(prevEvent, currEvent);
  }, [disableJourneys, prevEvent, currEvent]);

  const hasVerifiedFlightEvidence = useMemo(
    () =>
      Boolean(
        activeJourney.isDocumentedFlight &&
          currEvent?.verificationStatus === "verified" &&
          (currEvent?.confidence === "confirmed" || currEvent?.confidence === "strong") &&
          ((currEvent?.sourceIds && currEvent.sourceIds.length > 0) ||
            (currEvent?.sources && currEvent.sources.length > 0))
      ),
    [activeJourney.isDocumentedFlight, currEvent]
  );

  const corridorStatusLabel = hasVerifiedFlightEvidence
    ? "Verified Flight Log"
    : activeJourney.isDocumentedFlight
    ? "Documented Flight Metadata"
    : "Suggested Corridor";

  // Synchronize telemetry state before route resolution and when switching map modes or expanding HUD
  useEffect(() => {
    if (!activeJourney.isJourney || !prevEvent || !currEvent) return;
    const isAir = isAirTransport(activeJourney.mode);
    if (mapMode !== "webgl" || !mapLoaded) {
      finalizeArrivalTelemetry(isAir);
    } else {
      setTelemetryValues(getInitialTelemetryAlt(activeJourney.mode), "0%", true);
    }
  }, [
    activeJourney.isJourney,
    activeJourney.mode,
    prevEvent,
    currEvent,
    mapMode,
    mapLoaded,
    getInitialTelemetryAlt,
    setTelemetryValues,
    finalizeArrivalTelemetry,
  ]);

  useEffect(() => {
    if (!hudExpanded) return;
    if (telemetryAltRef.current && telemetryStateRef.current.alt) {
      telemetryAltRef.current.textContent = telemetryStateRef.current.alt;
    }
    if (telemetryProgressRef.current && telemetryStateRef.current.progress) {
      telemetryProgressRef.current.textContent = telemetryStateRef.current.progress;
    }
    if (telemetryLiveRef.current && telemetryStateRef.current.announcement) {
      telemetryLiveRef.current.textContent = telemetryStateRef.current.announcement;
    }
  }, [hudExpanded]);

  const pointsRef = useRef(points);
  const mapThemeRef = useRef(mapTheme);
  const selectedEventRef = useRef(selectedEvent);
  const activeJourneyRef = useRef(activeJourney);
  const disableJourneysRef = useRef(disableJourneys);
  const isCatalogModeRef = useRef(isCatalogMode);

  const selectedIndexRef = useRef(selectedIndex);
  useEffect(() => {
    pointsRef.current = points;
    mapThemeRef.current = mapTheme;
    selectedEventRef.current = selectedEvent;
    activeJourneyRef.current = activeJourney;
    selectedIndexRef.current = selectedIndex;
    disableJourneysRef.current = disableJourneys;
    isCatalogModeRef.current = isCatalogMode;
  }, [points, mapTheme, selectedEvent, activeJourney, selectedIndex, disableJourneys, isCatalogMode]);

  // Escape key collapses expanded map view
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsExpanded(false);
        setTimeout(() => mapInstanceRef.current?.resize(), 100);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isExpanded]);

  // Notify parent rail when fullscreen map state changes so stacking context elevates cleanly
  useEffect(() => {
    onExpandedChange?.(isExpanded);
  }, [isExpanded, onExpandedChange]);

  // Resize WebGL canvas whenever a hidden parent container becomes visible again
  useEffect(() => {
    if (!visible || !mapLoaded) return;
    const raf = requestAnimationFrame(() => {
      mapInstanceRef.current?.resize();
    });
    return () => cancelAnimationFrame(raf);
  }, [visible, mapLoaded]);

  // Group overlapping points by proximity and venue identity for SVG view
  const clusters = useMemo(() => {
    const map = new Map<string, typeof coords>();
    coords.forEach((pt) => {
      const venueKey = pt.e.venueName ? pt.e.venueName.trim().toLowerCase() : "";
      const key =
        pt.e.pointType === "catalog-venue"
          ? `${pt.x.toFixed(2)}_${pt.y.toFixed(2)}_catalog_${pt.e.id}`
          : `${pt.x.toFixed(2)}_${pt.y.toFixed(2)}_${venueKey || pt.e.id}`;
      const existing = map.get(key) || [];
      existing.push(pt);
      map.set(key, existing);
    });
    const rawClusters = Array.from(map.entries()).map(([clusterKey, group]) => {
      const topPt = group.find((p) => p.e.id === selected || p.e.slug === selected) || group[group.length - 1];
      const hasSelected = group.some((p) => p.e.id === selected || p.e.slug === selected);
      const isVisited = group.some((p) => chronologicalPoints.some((cp) => cp.id === p.e.id));
      const isCatalogVenue = group.every((p) => p.e.pointType === "catalog-venue");
      const allVerified = !isCatalogVenue && group.every((p) => p.e.verificationStatus === "verified");
      const catalogRecordCount = group.some((p) => p.e.eventCount != null)
        ? group.reduce((acc, p) => acc + (p.e.eventCount ?? 0), 0)
        : undefined;
      return {
        clusterKey,
        x: topPt.x,
        y: topPt.y,
        event: topPt.e,
        count: group.length,
        catalogRecordCount,
        hasSelected,
        isVisited,
        isCatalogVenue,
        allVerified,
      };
    });

    const coordBuckets = new Map<string, string[]>();
    rawClusters.forEach((c) => {
      const coordKey = `${c.x.toFixed(2)}_${c.y.toFixed(2)}`;
      const list = coordBuckets.get(coordKey) || [];
      list.push(c.clusterKey);
      coordBuckets.set(coordKey, list);
    });

    return rawClusters.map((c) => {
      const coordKey = `${c.x.toFixed(2)}_${c.y.toFixed(2)}`;
      const bucket = coordBuckets.get(coordKey) || [c.clusterKey];
      const idx = bucket.indexOf(c.clusterKey);
      const [offsetPxX, offsetPxY] = computeCoincidentPinOffset(idx, bucket.length, 22);
      return {
        ...c,
        offsetPxX,
        offsetPxY,
      };
    });
  }, [coords, selected, chronologicalPoints]);

  const { pastArcs, futureArcs } = useMemo(() => {
    if (disableJourneys || coords.length < 2) return { pastArcs: "", futureArcs: "" };
    const pastIdx = Math.max(0, selectedIndex);
    const pastCoords = coords.slice(0, pastIdx + 1);
    const futureCoords = coords.slice(pastIdx);

    const buildArcString = (pts: typeof coords) => {
      if (pts.length < 2) return "";
      return pts.reduce((acc, curr, i, arr) => {
        if (i === 0) return `M ${curr.x} ${curr.y}`;
        const prev = arr[i - 1];
        const mx = (prev.x + curr.x) / 2;
        const my = Math.min(prev.y, curr.y) - 6;
        return `${acc} Q ${mx} ${my} ${curr.x} ${curr.y}`;
      }, "");
    };

    return {
      pastArcs: buildArcString(pastCoords),
      futureArcs: buildArcString(futureCoords),
    };
  }, [coords, selectedIndex, disableJourneys]);

  const arcs = useMemo(() => {
    if (disableJourneys || coords.length < 2) return "";
    return coords.reduce((acc, curr, i, arr) => {
      if (i === 0) return `M ${curr.x} ${curr.y}`;
      const prev = arr[i - 1];
      const mx = (prev.x + curr.x) / 2;
      const my = Math.min(prev.y, curr.y) - 6;
      return `${acc} Q ${mx} ${my} ${curr.x} ${curr.y}`;
    }, "");
  }, [coords, disableJourneys]);

  // Active Journey SVG arc path
  const activeSvgArc = useMemo(() => {
    if (disableJourneys || !activeJourney.isJourney || !prevEvent || !currEvent || prevEvent.latitude == null || prevEvent.longitude == null || currEvent.latitude == null || currEvent.longitude == null) {
      return "";
    }
    const p1 = project(prevEvent.latitude, prevEvent.longitude);
    const p2 = project(currEvent.latitude, currEvent.longitude);
    const mx = (p1.x + p2.x) / 2;
    const my = Math.min(p1.y, p2.y) - 8;
    return `M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`;
  }, [activeJourney.isJourney, prevEvent, currEvent, disableJourneys]);

  // Transform Request to attach Mapbox access token or CARTO key to resource requests
  const transformRequest = useCallback((url: string) => {
    if (MAPBOX_TOKEN && (url.startsWith("mapbox://") || url.includes("mapbox.com"))) {
      if (!url.includes("access_token=")) {
        const separator = url.includes("?") ? "&" : "?";
        return { url: `${url}${separator}access_token=${MAPBOX_TOKEN}` };
      }
    }
    if (CARTO_API_KEY && (url.includes("cartocdn.com") || url.includes("carto.com"))) {
      if (!url.includes("key=") && !url.includes("api_key=")) {
        const separator = url.includes("?") ? "&" : "?";
        return { url: `${url}${separator}key=${CARTO_API_KEY}` };
      }
    }
    return { url };
  }, []);

  // Initialize MapLibre / Mapbox WebGL instance
  useEffect(() => {
    if (mapMode !== "webgl") return;

    let isCancelled = false;
    let localMap: MapLibreMap | null = null;
    const markerEntries = markerEntriesRef.current;
    fallbackAttemptedRef.current = false;

    async function initMap() {
      try {
        const { Map } = await import("maplibre-gl");
        if (isCancelled || !mapContainerRef.current) return;

        const validCatalogPoints = pointsRef.current.filter(
          (p) => p.longitude != null && p.latitude != null
        );
        const shouldFitCatalog =
          !selectedEventRef.current &&
          isCatalogModeRef.current &&
          pointsRef.current.length > 1 &&
          validCatalogPoints.length > 0;

        const initialCenter: [number, number] =
          selectedEventRef.current?.longitude != null && selectedEventRef.current?.latitude != null
            ? [selectedEventRef.current.longitude, selectedEventRef.current.latitude]
            : shouldFitCatalog
            ? [
                validCatalogPoints.reduce((sum, p) => sum + (p.longitude as number), 0) /
                  validCatalogPoints.length,
                validCatalogPoints.reduce((sum, p) => sum + (p.latitude as number), 0) /
                  validCatalogPoints.length,
              ]
            : pointsRef.current.length > 0 &&
              pointsRef.current[pointsRef.current.length - 1].longitude != null &&
              pointsRef.current[pointsRef.current.length - 1].latitude != null
            ? [
                pointsRef.current[pointsRef.current.length - 1].longitude!,
                pointsRef.current[pointsRef.current.length - 1].latitude!,
              ]
            : [35.2137, 31.7683]; // Default Levant coordinates

        const initialStyle =
          mapThemeRef.current === "satellite"
            ? (MAPBOX_TOKEN && !MAPBOX_SATELLITE_STYLE.includes("satellite-raster")
                ? MAPBOX_SATELLITE_STYLE
                : FALLBACK_RASTER_SATELLITE_STYLE)
            : mapThemeRef.current === "dark"
            ? (MAPBOX_TOKEN ? MAPBOX_DARK_STYLE : FALLBACK_RASTER_DARK_STYLE)
            : (MAPBOX_TOKEN ? CARTO_VOYAGER_STYLE : FALLBACK_RASTER_VOYAGER_STYLE);

        const isAir = isAirTransport(activeJourneyRef.current.mode);
        const cam = getThemeCameraSettings(mapThemeRef.current, isAir, activeJourneyRef.current.bearing);

        const initialZoom = shouldFitCatalog
          ? 2.0
          : selectedEventRef.current?.venueName
          ? (mapThemeRef.current === "satellite" ? 13.0 : 11.5)
          : (mapThemeRef.current === "satellite" ? 6.5 : 5.0);

        const map = new Map({
          container: mapContainerRef.current,
          style: initialStyle,
          center: initialCenter,
          zoom: initialZoom,
          pitch: cam.pitch,
          bearing: cam.bearing,
          attributionControl: { compact: true },
          transformRequest,
        });

        localMap = map;
        mapInstanceRef.current = map;

        map.on("error", (e) => {
          if (
            !fallbackAttemptedRef.current &&
            (e.error?.message?.includes("style") || e.error?.message?.includes("fetch"))
          ) {
            fallbackAttemptedRef.current = true;
            console.warn(
              `Switching map to resilient fallback raster style for theme '${mapThemeRef.current}' due to style loading notice:`,
              e.error
            );
            try {
              if (mapThemeRef.current === "dark") {
                map.setStyle(FALLBACK_RASTER_DARK_STYLE);
              } else if (mapThemeRef.current === "satellite") {
                map.setStyle(FALLBACK_RASTER_SATELLITE_STYLE);
              } else {
                map.setStyle(FALLBACK_RASTER_VOYAGER_STYLE);
              }
            } catch {
              setWebGlSupported(false);
              setMapMode("svg");
            }
          }
        });

        const setupMapLayers = () => {
          if (isCancelled) return;
          setMapLoaded(true);
          syncMapTrajectories(map, pointsRef.current, selectedIndexRef.current, mapThemeRef.current, disableJourneysRef.current);
          if (activeLegRouteRef.current && !disableJourneysRef.current) {
            updateActiveLegRoute(map, activeLegRouteRef.current.curvePoints, activeLegRouteRef.current.mode);
          }
          map.resize();
          if (!selectedEventRef.current && isCatalogModeRef.current && pointsRef.current.length > 1) {
            fitCatalogBounds(map, pointsRef.current, mapThemeRef.current, 0);
          }
        };

        map.on("load", setupMapLayers);
        map.on("style.load", () => {
          if (!isCancelled) {
            syncMapTrajectories(map, pointsRef.current, selectedIndexRef.current, mapThemeRef.current, disableJourneysRef.current);
            if (activeLegRouteRef.current && !disableJourneysRef.current) {
              updateActiveLegRoute(map, activeLegRouteRef.current.curvePoints, activeLegRouteRef.current.mode);
            }
          }
        });

        setTimeout(() => {
          if (!isCancelled && mapInstanceRef.current) {
            mapInstanceRef.current.resize();
          }
        }, 150);
      } catch (err) {
        console.warn("WebGL Map failed to initialize, falling back to SVG vector view:", err);
        setWebGlSupported(false);
        setMapMode("svg");
      }
    }

    initMap();

    return () => {
      isCancelled = true;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      markerEntries.forEach(({ marker }) => marker.remove());
      markerEntries.clear();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (localMap) {
        localMap.remove();
        localMap = null;
      }
      mapInstanceRef.current = null;
      setMapLoaded(false);
    };
  }, [mapMode, transformRequest]);

  // Keep map canvas dimensions synchronized with container layout shifts
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const observer = new ResizeObserver(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.resize();
      }
    });

    observer.observe(mapContainerRef.current);
    return () => observer.disconnect();
  }, [isExpanded]);

  // Switch map themes with distinct cinematic camera angles & positions
  const handleThemeChange = (nextTheme: "geopolitical" | "dark" | "satellite") => {
    if (!mapInstanceRef.current) return;
    fallbackAttemptedRef.current = false;
    setMapTheme(nextTheme);

    const targetStyle =
      nextTheme === "satellite"
        ? (MAPBOX_TOKEN && !MAPBOX_SATELLITE_STYLE.includes("satellite-raster")
            ? MAPBOX_SATELLITE_STYLE
            : FALLBACK_RASTER_SATELLITE_STYLE)
        : nextTheme === "dark"
        ? (MAPBOX_TOKEN ? MAPBOX_DARK_STYLE : FALLBACK_RASTER_DARK_STYLE)
        : (MAPBOX_TOKEN ? CARTO_VOYAGER_STYLE : FALLBACK_RASTER_VOYAGER_STYLE);

    mapInstanceRef.current.setStyle(targetStyle);

    // Apply distinct camera perspective tailored for each theme
    const isAir = isAirTransport(activeJourney.mode);
    const cam = getThemeCameraSettings(nextTheme, isAir, activeJourney.bearing);
    mapInstanceRef.current.easeTo({
      pitch: cam.pitch,
      bearing: cam.bearing,
      duration: cam.duration,
    });
  };

  // Update Map markers and run dynamic transit animation based on transport mode
  useEffect(() => {
    if (mapMode !== "webgl" || !mapInstanceRef.current || !mapLoaded) return;

    let isCancelled = false;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const map = mapInstanceRef.current;

    import("maplibre-gl").then(async ({ Marker }) => {
      if (isCancelled) return;

      const activeEl = document.activeElement;
      const focusedVenueId =
        activeEl instanceof HTMLButtonElement &&
        mapContainerRef.current?.contains(activeEl) &&
        activeEl.dataset.venueId
          ? activeEl.dataset.venueId
          : null;

      // Group points by location and venue identity so distinct venues receive distinct pins
      const grouped = new Map<string, typeof points>();
      points.forEach((p) => {
        const venueKey = p.venueName ? p.venueName.trim().toLowerCase() : (p.city || "").toLowerCase();
        const normLng = p.longitude != null ? normalizeMapLongitude(p.longitude).toFixed(4) : undefined;
        const key =
          p.pointType === "catalog-venue"
            ? `${p.latitude?.toFixed(4)}_${normLng}_catalog_${p.id}`
            : `${p.latitude?.toFixed(4)}_${normLng}_${venueKey || p.id}`;
        const list = grouped.get(key) || [];
        list.push(p);
        grouped.set(key, list);
      });

      const coordBuckets = new Map<string, string[]>();
      grouped.forEach((eventList, groupKey) => {
        const rep = eventList.find((e) => e.id === selected || e.slug === selected) || eventList[eventList.length - 1];
        if (rep.latitude == null || rep.longitude == null) return;
        const coordKey = `${rep.latitude.toFixed(4)}_${normalizeMapLongitude(rep.longitude).toFixed(4)}`;
        const bucket = coordBuckets.get(coordKey) || [];
        bucket.push(groupKey);
        coordBuckets.set(coordKey, bucket);
      });

      const visitedIdSet = new Set(chronologicalPoints.map((cp) => cp.id));
      const seenGroupKeys = new Set<string>();
      let replacementFocusTarget: HTMLButtonElement | null = null;

      grouped.forEach((eventList, groupKey) => {
        const rep = eventList.find((e) => e.id === selected || e.slug === selected) || eventList[eventList.length - 1];
        if (rep.latitude == null || rep.longitude == null) return;
        const { longitude, latitude } = rep;
        seenGroupKeys.add(groupKey);
        const coordKey = `${latitude.toFixed(4)}_${normalizeMapLongitude(longitude).toFixed(4)}`;
        const bucket = coordBuckets.get(coordKey) || [groupKey];
        const pinOffset = computeCoincidentPinOffset(bucket.indexOf(groupKey), bucket.length, 18);

        const isSelected = eventList.some((e) => e.id === selected || e.slug === selected);
        const isVisited = eventList.some((e) => visitedIdSet.has(e.id));
        const isCatalogVenue = eventList.every((e) => e.pointType === "catalog-venue");
        const isVerified = !isCatalogVenue && eventList.every((e) => e.verificationStatus === "verified");
        const catalogRecordCount = eventList.some((e) => e.eventCount != null)
          ? eventList.reduce((acc, e) => acc + (e.eventCount ?? 0), 0)
          : undefined;

        const existingEntry = markerEntriesRef.current.get(groupKey);
        const el = existingEntry ? existingEntry.el : document.createElement("button");
        el.type = "button";
        el.dataset.venueId = rep.id;
        const verificationClass = isCatalogVenue
          ? "catalog-venue"
          : isVerified
            ? "verified"
            : "provisional";
        const themeClass =
          mapTheme === "satellite"
            ? "satellite-theme"
            : mapTheme === "geopolitical"
              ? "geopolitical-theme"
              : "dark-theme";
        el.classList.remove(
          "webgl-map-marker",
          "forensic-pin",
          "selected",
          "active-focus",
          "visited",
          "future-location",
          "catalog-venue",
          "verified",
          "provisional",
          "satellite-theme",
          "geopolitical-theme",
          "dark-theme"
        );
        el.classList.add(
          "webgl-map-marker",
          "forensic-pin",
          ...(isSelected ? ["selected", "active-focus"] : [isVisited ? "visited" : "future-location"]),
          verificationClass,
          themeClass
        );

        const venueDisplayName = rep.venueName || rep.city;
        const tooltipText = `${venueDisplayName} · ${
          eventList.length > 1 ? `${eventList.length} events` : rep.eventName
        }`;
        const ariaLabelText = buildMapPinAriaLabel({
          rep,
          clusterCount: eventList.length,
          catalogRecordCount,
          isSelected,
          disableJourneys,
        });

        el.setAttribute("aria-label", ariaLabelText);
        el.setAttribute("aria-pressed", isSelected ? "true" : "false");

        const pinWrap = document.createElement("div");
        pinWrap.className = "pin-visual-wrapper";

        // Forensic Pin SVG teardrop with center dot
        const pinSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        pinSvg.setAttribute("class", "forensic-pin-svg");
        pinSvg.setAttribute("viewBox", "0 0 24 32");
        pinSvg.setAttribute("width", isSelected ? "28" : "22");
        pinSvg.setAttribute("height", isSelected ? "36" : "30");
        pinSvg.setAttribute("fill", "none");
        pinSvg.setAttribute("aria-hidden", "true");

        const pinPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        pinPath.setAttribute(
          "d",
          "M12 0C5.373 0 0 5.373 0 12c0 8.5 10.5 18.5 11.4 19.4.3.3.9.3 1.2 0C13.5 30.5 24 20.5 24 12c0-6.627-5.373-12-12-12z"
        );
        pinPath.setAttribute("class", "pin-drop-body");

        const pinCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        pinCircle.setAttribute("cx", "12");
        pinCircle.setAttribute("cy", "11.5");
        pinCircle.setAttribute("r", "4");
        pinCircle.setAttribute("class", "pin-center-dot");

        pinSvg.appendChild(pinPath);
        pinSvg.appendChild(pinCircle);
        pinWrap.appendChild(pinSvg);

        if (isSelected) {
          const pulseRing = document.createElement("span");
          pulseRing.className = "pin-pulse-wave";
          pulseRing.setAttribute("aria-hidden", "true");
          pinWrap.appendChild(pulseRing);
        }

        const dot = document.createElement("span");
        dot.className = "marker-dot";
        dot.setAttribute("aria-hidden", "true");
        pinWrap.appendChild(dot);

        if (eventList.length > 1) {
          const countBadge = document.createElement("span");
          countBadge.className = "marker-count";
          countBadge.textContent = String(eventList.length);
          countBadge.setAttribute("aria-hidden", "true");
          pinWrap.appendChild(countBadge);
        }

        const tooltip = document.createElement("span");
        tooltip.className = "marker-tooltip";
        tooltip.textContent = tooltipText;
        tooltip.setAttribute("aria-hidden", "true");

        // Venue and City Badge displaying rich venue details
        const venuePill = document.createElement("div");
        venuePill.className = "marker-city-pill marker-venue-badge";

        const venueTitleSpan = document.createElement("span");
        venueTitleSpan.className = "venue-title-text";
        venueTitleSpan.textContent = venueDisplayName;
        venuePill.appendChild(venueTitleSpan);

        if (rep.venueName && rep.venueName !== rep.city) {
          const venueSubSpan = document.createElement("small");
          venueSubSpan.className = "venue-sub-text";
          venueSubSpan.textContent = rep.city;
          venuePill.appendChild(venueSubSpan);
        }

        venuePill.setAttribute("aria-hidden", "true");
        el.replaceChildren(pinWrap, tooltip, venuePill);

        const activateCurrent = () => {
          onSelectRef.current?.(rep.id);
        };

        if (existingEntry) {
          existingEntry.onActivate = activateCurrent;
          existingEntry.marker.setLngLat([longitude, latitude]);
          if (typeof existingEntry.marker.setOffset === "function") {
            existingEntry.marker.setOffset(pinOffset);
          }
        } else {
          const newEntry = {
            marker: null as unknown as MapLibreMarker,
            el,
            onActivate: activateCurrent,
          };
          el.addEventListener("click", () => newEntry.onActivate());
          el.addEventListener("keydown", (evt) => {
            if (evt.key === "Enter" || evt.key === " ") {
              evt.preventDefault();
              newEntry.onActivate();
            }
          });
          newEntry.marker = new Marker({ element: el, anchor: "bottom", offset: pinOffset })
            .setLngLat([longitude, latitude])
            .addTo(map);
          markerEntriesRef.current.set(groupKey, newEntry);
          if (
            focusedVenueId &&
            eventList.some((e) => e.id === focusedVenueId || e.slug === focusedVenueId)
          ) {
            replacementFocusTarget = el;
          }
        }
      });

      markerEntriesRef.current.forEach((entry, key) => {
        if (!seenGroupKeys.has(key)) {
          entry.marker.remove();
          markerEntriesRef.current.delete(key);
        }
      });

      if (replacementFocusTarget && document.activeElement !== replacementFocusTarget) {
        (replacementFocusTarget as HTMLButtonElement).focus({ preventScroll: true });
      }

      // Synchronize darkened past trails and future trajectories
      syncMapTrajectories(map, points, selectedIndex, mapTheme, disableJourneys);

      // Clear any prior animated transit vehicle markers without touching retained catalog/event pins
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      // Dynamic Transit Animation: Air/Helicopter 3D Arc vs Ground Progressively Drawn Network Path
      if (
        activeJourney.isJourney &&
        prevEvent &&
        currEvent &&
        prevEvent.longitude != null &&
        prevEvent.latitude != null &&
        currEvent.longitude != null &&
        currEvent.latitude != null
      ) {
        const isAir = isAirTransport(activeJourney.mode);
        activeLegRouteRef.current = null;
        updateActiveLegRoute(map, [], activeJourney.mode);
        setTelemetryValues(getInitialTelemetryAlt(activeJourney.mode), "0%", true);
        let curvePoints: TrajectoryPoint[] = [];

        if (isAir) {
          // Mode 1: Air & Helicopter Transit
          // Resolves documented real flight coordinates if available; otherwise auto-defaults to standard Great-Circle 3D airway corridor
          curvePoints = resolveFlightCorridorTrajectory(
            currEvent,
            prevEvent,
            activeJourney.mode,
            60
          );
        } else {
          // Mode 2: Car, Rail, Boat, & Ground Transit
          // Fetch actual geographic LineString path from routing service (Mapbox Directions / OSRM)
          try {
            curvePoints = await fetchTransitRoute(
              [prevEvent.longitude, prevEvent.latitude],
              [currEvent.longitude, currEvent.latitude],
              activeJourney.mode,
              { numSamplePoints: 60 }
            );
          } catch {
            curvePoints = resolveRouteTrajectory(currEvent, prevEvent, 60);
          }
        }

        if (isCancelled || !curvePoints.length) return;

        activeLegRouteRef.current = { curvePoints, mode: activeJourney.mode };

        // Initialize active leg route layer
        updateActiveLegRoute(map, curvePoints, activeJourney.mode, 0);

        // Calculate theme-specific 3D camera angles and positions
        const minLng = Math.min(prevEvent.longitude, currEvent.longitude);
        const maxLng = Math.max(prevEvent.longitude, currEvent.longitude);
        const minLat = Math.min(prevEvent.latitude, currEvent.latitude);
        const maxLat = Math.max(prevEvent.latitude, currEvent.latitude);

        const themeCam = getThemeCameraSettings(mapTheme, isAir, activeJourney.bearing);

        try {
          map.fitBounds(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            {
              padding: { top: 90, bottom: 90, left: 90, right: 90 },
              pitch: themeCam.pitch,
              bearing: themeCam.bearing,
              duration: themeCam.duration,
              maxZoom: mapTheme === "satellite" ? 14 : 12,
              essential: true,
            }
          );
        } catch {
          // Ignore if map bounds calculation was interrupted
        }

        // Create Animated Vehicle Marker
        const vehicleEl = document.createElement("div");
        vehicleEl.className = `moving-vehicle-marker mode-${activeJourney.iconName} mode-${activeJourney.mode} animated-travel ${
          isAir ? "vehicle-air-3d" : "vehicle-ground"
        }`;
        vehicleEl.setAttribute("role", "img");
        vehicleEl.setAttribute("aria-label", activeJourney.description);
        vehicleEl.title = activeJourney.description;

        // Dynamic 3D altitude shadow and contrail vapor emitter for air transit
        if (isAir) {
          const shadowEl = document.createElement("div");
          shadowEl.className = "vehicle-altitude-shadow";
          shadowEl.setAttribute("aria-hidden", "true");
          vehicleEl.appendChild(shadowEl);

          const contrailEmitter = document.createElement("div");
          contrailEmitter.className = "vehicle-contrail-emitter";
          contrailEmitter.setAttribute("aria-hidden", "true");
          vehicleEl.appendChild(contrailEmitter);
        }

        const iconWrap = document.createElement("div");
        iconWrap.className = "vehicle-icon-bubble";
        iconWrap.style.transform = `rotate(${curvePoints[0]?.bearing ?? activeJourney.bearing}deg)`;
        iconWrap.setAttribute("aria-hidden", "true");

        // Custom SVG / image asset renderer with emoji fallback and failure caching
        const iconSrc = getVehicleAssetPath(activeJourney.iconName, activeJourney.mode);
        if (failedVehicleAssets.has(iconSrc)) {
          const symbol = document.createElement("span");
          symbol.className = "vehicle-symbol";
          symbol.textContent = activeJourney.emoji;
          iconWrap.appendChild(symbol);
        } else {
          const iconImg = document.createElement("img");
          iconImg.className = "vehicle-icon-asset";
          iconImg.src = iconSrc;
          iconImg.alt = activeJourney.label;
          iconImg.onerror = () => {
            iconImg.onerror = null;
            failedVehicleAssets.add(iconSrc);
            iconImg.remove();
            if (!iconWrap.querySelector(".vehicle-symbol")) {
              const symbol = document.createElement("span");
              symbol.className = "vehicle-symbol";
              symbol.textContent = activeJourney.emoji;
              iconWrap.appendChild(symbol);
            }
          };
          iconWrap.appendChild(iconImg);
        }
        vehicleEl.appendChild(iconWrap);

        const tag = document.createElement("div");
        tag.className = "vehicle-journey-tag";
        tag.setAttribute("aria-hidden", "true");

        const modeSpan = document.createElement("span");
        modeSpan.textContent = activeJourney.label;
        const distSmall = document.createElement("small");
        distSmall.textContent = `${activeJourney.formattedDistance}${
          activeJourney.formattedDuration ? ` · ${activeJourney.formattedDuration}` : ""
        }`;

        tag.appendChild(modeSpan);
        tag.appendChild(distSmall);
        vehicleEl.appendChild(tag);

        const initialPoint = curvePoints[0] || {
          lng: (prevEvent.longitude + currEvent.longitude) / 2,
          lat: (prevEvent.latitude + currEvent.latitude) / 2,
          bearing: activeJourney.bearing,
        };

        const vehicleMarker = new Marker({ element: vehicleEl, anchor: "center" })
          .setLngLat([initialPoint.lng, initialPoint.lat])
          .addTo(map);

        markersRef.current.push(vehicleMarker);

        // Check for user preference for reduced motion
        const prefersReducedMotion =
          typeof window !== "undefined" &&
          window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (prefersReducedMotion) {
          const finalPt = curvePoints[curvePoints.length - 1];
          if (finalPt && vehicleMarker) {
            vehicleMarker.setLngLat([finalPt.lng, finalPt.lat]);
            iconWrap.style.transform = `rotate(${finalPt.bearing}deg)`;
            updateActiveLegRoute(map, curvePoints, activeJourney.mode);
            finalizeArrivalTelemetry(isAir);
          }
        } else {
          // Dynamic Transit Animation Sequence
          let startTimestamp: number | null = null;
          const animDuration = 2600; // ms

          const animateLeg = (timestamp: number) => {
            if (isCancelled) return;
            if (!startTimestamp) startTimestamp = timestamp;
            const elapsed = timestamp - startTimestamp;
            const rawProgress = Math.min(elapsed / animDuration, 1.0);
            // Smooth easeInOutQuad easing
            const p =
              rawProgress < 0.5
                ? 2 * rawProgress * rawProgress
                : 1 - Math.pow(-2 * rawProgress + 2, 2) / 2;
            const ptIndex = Math.min(
              Math.floor(p * (curvePoints.length - 1)),
              curvePoints.length - 1
            );
            const currPt = curvePoints[ptIndex];

            if (currPt && vehicleMarker) {
              vehicleMarker.setLngLat([currPt.lng, currPt.lat]);
              iconWrap.style.transform = `rotate(${currPt.bearing}deg)`;

              if (isAir) {
                // 3D Arc elevation visual translation and scaling
                const maxAlt = activeJourney.mode === "helicopter" ? 1500 : 11500;
                const alt = currPt.altitudeMeters ?? 0;
                const elevFraction = alt / Math.max(maxAlt, 1);
                const elevationPx = Math.round(28 * elevFraction);
                const scale = currPt.scale || (1.0 + 0.3 * elevFraction);
                iconWrap.style.transform = `translateY(-${elevationPx}px) scale(${scale}) rotate(${currPt.bearing}deg)`;

                const shadowEl = vehicleEl.querySelector(".vehicle-altitude-shadow") as HTMLElement | null;
                if (shadowEl) {
                  const shadowScale = 1.0 + 0.5 * elevFraction;
                  const shadowOpacity = Math.max(0.2, 0.7 - 0.4 * elevFraction);
                  shadowEl.style.transform = `scale(${shadowScale})`;
                  shadowEl.style.opacity = String(shadowOpacity);
                }
                // Progressive contrail drawing along 3D flight arc
                updateActiveLegRoute(map, curvePoints, activeJourney.mode, ptIndex);
              } else {
                // Progressive solid route line drawing along exact road/rail network
                updateActiveLegRoute(map, curvePoints, activeJourney.mode, ptIndex);
              }

              // Update real-time 60fps telemetry HUD values using eased route progress
              const alt = currPt.altitudeMeters ?? (isAir ? 10500 : 0);
              const altText = isAir
                ? `${Math.round(alt).toLocaleString()} m (${Math.round(alt * 3.28084).toLocaleString()} ft)`
                : "Ground Surface";
              setTelemetryValues(altText, `${Math.round(p * 100)}%`);

              // Smooth camera panning to follow transit along travel route
              if (rawProgress < 1.0 && activeJourney.distanceKm > 150) {
                map.easeTo({
                  center: [currPt.lng, currPt.lat],
                  pitch: themeCam.pitch,
                  bearing: themeCam.bearing,
                  duration: 80,
                  essential: false,
                });
              }
            }

            if (rawProgress < 1.0) {
              animFrameRef.current = requestAnimationFrame(animateLeg);
            } else {
              // Ensure complete solid line is finalized on arrival
              updateActiveLegRoute(map, curvePoints, activeJourney.mode);
              finalizeArrivalTelemetry(isAir);
            }
          };

          animFrameRef.current = requestAnimationFrame(animateLeg);
        }
      } else {
        activeLegRouteRef.current = null;
        updateActiveLegRoute(map, [], activeJourney.mode);
      }
    });

    return () => {
      isCancelled = true;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
    };
  }, [
    points,
    chronologicalPoints,
    selected,
    selectedIndex,
    mapLoaded,
    mapMode,
    mapTheme,
    activeJourney,
    prevEvent,
    currEvent,
    getInitialTelemetryAlt,
    setTelemetryValues,
    finalizeArrivalTelemetry,
    disableJourneys,
  ]);

  // Smooth fly-to camera movement on selection change with high-resolution venue zoom
  useEffect(() => {
    if (mapMode !== "webgl" || !mapInstanceRef.current) return;
    if (!selectedEvent) {
      if (isCatalogMode && points.length > 1) {
        fitCatalogBounds(mapInstanceRef.current, points, mapTheme, 800);
      }
      return;
    }
    if (selectedEvent.longitude == null || selectedEvent.latitude == null) return;
    if (activeJourney.isJourney) return; // Managed by journey camera framing

    const isAir = isAirTransport(activeJourney.mode);
    const cam = getThemeCameraSettings(mapTheme, isAir, 0);

    const targetZoom =
      mapTheme === "satellite"
        ? (selectedEvent.venueName ? 13.5 : 11.0)
        : (selectedEvent.venueName ? 12.0 : 7.0);

    mapInstanceRef.current.flyTo({
      center: [selectedEvent.longitude, selectedEvent.latitude],
      zoom: targetZoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
      duration: 1100,
    });
  }, [selectedEvent, mapMode, mapTheme, activeJourney.isJourney, activeJourney.mode, isCatalogMode, points]);

  return (
    <div
      className={`evidence-map-wrapper ${isExpanded ? "expanded-view" : ""} ${
        mapTheme === "satellite"
          ? "satellite-active"
          : mapTheme === "geopolitical"
          ? "geopolitical-active"
          : "dark-active"
      }`}
      role="group"
      aria-label={
        disableJourneys
          ? `Geospatial map showing ${points.length} documented venues`
          : `Geospatial map showing ${points.length} documented event locations and chronological trajectories`
      }
    >
      {/* Live Region for Screen Readers */}
      <div className="sr-only" role="status" aria-live="polite">
        {selected && selectedEvent && (selectedEvent.id === selected || selectedEvent.slug === selected)
          ? disableJourneys || selectedEvent.pointType === "catalog-venue" || !selectedEvent.startDate
            ? `Selected venue: ${selectedEvent.venueName || selectedEvent.eventName}${selectedEvent.city ? `, ${selectedEvent.city}` : ""}${selectedEvent.country ? `, ${selectedEvent.country}` : ""}`
            : `Selected event: ${selectedEvent.eventName}, ${selectedEvent.city}, ${selectedEvent.startDate}`
          : ""}
      </div>

      {/* Floating Forensic Transit Telemetry HUD - Bottom Left */}
      {activeJourney.isJourney && prevEvent && currEvent && (
        <aside
          role="region"
          className={`map-transit-hud ${hudExpanded ? "expanded" : "collapsed"}`}
          aria-label="Active transit corridor telemetry"
        >
          <div
            ref={telemetryLiveRef}
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          />
          <div className="transit-hud-header">
            <div className="transit-hud-badge">
              <span className="transit-live-indicator" aria-hidden="true" />
              <span className="transit-mode-name">{activeJourney.label}</span>
            </div>
            <button
              type="button"
              className="transit-hud-toggle-btn"
              onClick={() => setHudExpanded((prev) => !prev)}
              aria-label={hudExpanded ? "Collapse transit telemetry" : "Expand transit telemetry"}
              aria-expanded={hudExpanded}
              title={hudExpanded ? "Collapse telemetry" : "Expand telemetry"}
            >
              {hudExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          <div className="transit-corridor-row">
            <span className="city-endpoint origin">{activeJourney.originCity || prevEvent.city}</span>
            <span className="corridor-arrow" aria-hidden="true">➔</span>
            <span className="city-endpoint dest">{activeJourney.destinationCity || currEvent.city}</span>
          </div>

          <div
            className="transit-telemetry-grid"
            hidden={!hudExpanded}
            aria-hidden={!hudExpanded}
          >
            <div className="telemetry-cell">
              <span className="telemetry-label">Distance</span>
              <span className="telemetry-value">{activeJourney.formattedDistance}</span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">Est. Time</span>
              <span className="telemetry-value">{activeJourney.formattedDuration || "Direct Transit"}</span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">{isAirTransport(activeJourney.mode) ? "Altitude" : "Elevation"}</span>
              <span ref={telemetryAltRef} className="telemetry-value">
                {getInitialTelemetryAlt(activeJourney.mode)}
              </span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">Transit Progress</span>
              <span ref={telemetryProgressRef} className="telemetry-value highlight-cyan">
                0%
              </span>
            </div>
            <div className="telemetry-cell full-width">
              <span className="telemetry-label">Corridor Status</span>
              <span className={`telemetry-badge ${hasVerifiedFlightEvidence ? "verified" : "provisional"}`}>
                <ShieldCheck size={11} className="badge-shield-icon" aria-hidden="true" />
                {corridorStatusLabel}
                {activeJourney.flightIdentifier ? ` · ${activeJourney.flightIdentifier}` : ""}
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* Map Control Actions Toolbar - Top Right */}
      <div className="map-toolbar" role="toolbar" aria-label="Map view controls">
        {/* Basemap Switcher: Geopolitical (Voyager / Blue Water) vs Dark Matter vs Satellite */}
        {webGlSupported && mapMode === "webgl" && (
          <div className="map-theme-group" role="group" aria-label="Basemap style selection">
            <button
              type="button"
              className={`map-tool-btn ${mapTheme === "geopolitical" ? "active" : ""}`}
              onClick={() => handleThemeChange("geopolitical")}
              aria-pressed={mapTheme === "geopolitical"}
              title="Geopolitical Map: Blue oceans, physical features & clear political borders"
              aria-label="Geopolitical map with blue oceans"
            >
              <MapIcon size={13} />
              <span>Geopolitical</span>
            </button>

            <button
              type="button"
              className={`map-tool-btn ${mapTheme === "dark" ? "active" : ""}`}
              onClick={() => handleThemeChange("dark")}
              aria-pressed={mapTheme === "dark"}
              title="Dark Forensic Basemap"
              aria-label="Dark forensic map"
            >
              <Layers size={13} />
              <span>Dark</span>
            </button>

            {Boolean(MAPBOX_SATELLITE_STYLE) && (
              <button
                type="button"
                className={`map-tool-btn ${mapTheme === "satellite" ? "active" : ""}`}
                onClick={() => handleThemeChange("satellite")}
                aria-pressed={mapTheme === "satellite"}
                disabled={!MAPBOX_SATELLITE_STYLE}
                title="Satellite Imagery"
                aria-label="Satellite layer"
              >
                <Globe size={13} />
                <span>Satellite</span>
              </button>
            )}
          </div>
        )}

        {/* Fallback Schematic SVG toggle */}
        {webGlSupported && (
          <button
            type="button"
            className={`map-tool-btn ${mapMode === "svg" ? "active" : ""}`}
            onClick={() => setMapMode(mapMode === "webgl" ? "svg" : "webgl")}
            aria-pressed={mapMode === "svg"}
            title={mapMode === "webgl" ? "Switch to Schematic Tactical Wireframe" : "Switch to Interactive Map View"}
            aria-label={mapMode === "svg" ? "Live Map mode" : "Schematic vector map mode"}
          >
            <MapPin size={13} />
            <span>{mapMode === "svg" ? "Live Map" : "Schematic"}</span>
          </button>
        )}
      </div>

      {/* Floating Vertical Navigation Controls - Bottom Right */}
      <div className="map-floating-controls" role="toolbar" aria-label="Map navigation controls">
        <button
          type="button"
          className="map-float-btn"
          onClick={() => {
            setIsExpanded((prev) => !prev);
            setTimeout(() => mapInstanceRef.current?.resize(), 100);
          }}
          aria-pressed={isExpanded}
          title={isExpanded ? "Collapse Map" : "Enlarge Map"}
          aria-label={isExpanded ? "Collapse map view" : "Enlarge map view"}
        >
          {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>

        {mapMode === "webgl" && (
          <>
            <button
              type="button"
              className="map-float-btn"
              onClick={() => mapInstanceRef.current?.zoomIn()}
              aria-label="Zoom in"
              title="Zoom In"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="map-float-btn"
              onClick={() => mapInstanceRef.current?.zoomOut()}
              aria-label="Zoom out"
              title="Zoom Out"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="map-float-btn"
              onClick={() => {
                if (!mapInstanceRef.current) return;
                const flyOptions: {
                  pitch: number;
                  bearing: number;
                  center?: [number, number];
                  zoom?: number;
                } = {
                  pitch: 0,
                  bearing: 0,
                };
                if (
                  selectedEvent &&
                  selectedEvent.longitude != null &&
                  selectedEvent.latitude != null
                ) {
                  flyOptions.center = [selectedEvent.longitude, selectedEvent.latitude];
                  flyOptions.zoom = 4.2;
                }
                mapInstanceRef.current.flyTo(flyOptions);
              }}
              aria-label="Reset orientation to North"
              title="Reset North Orientation"
            >
              <Compass size={15} />
            </button>
          </>
        )}
      </div>

      {/* WebGL Interactive Map Container */}
      {mapMode === "webgl" ? (
        <div
          ref={mapContainerRef}
          className="webgl-map-container"
          role="region"
          aria-label="Interactive geospatial map surface"
        />
      ) : (
        /* Schematic SVG Tactical Situation Room Wireframe Map View */
        <div className="svg-map-fallback" role="region" aria-label="Schematic vector map fallback">
          <svg
            className="vector-map-canvas"
            viewBox="0 0 100 100"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            {/* World Continent Tactical Landmass Outlines (Equirectangular Projection) */}
            <g className="continent-group">
              {/* North America */}
              <path
                className="continent-land"
                d="M 12 18 Q 18 12 30 14 Q 38 10 44 18 Q 42 28 35 34 Q 30 38 28 46 Q 24 48 20 44 Q 16 38 12 32 Z"
              />
              {/* South America */}
              <path
                className="continent-land"
                d="M 28 50 Q 38 48 42 58 Q 38 72 34 82 Q 30 84 28 76 Q 26 62 28 50 Z"
              />
              {/* Europe */}
              <path
                className="continent-land"
                d="M 46 22 Q 54 18 58 24 Q 56 32 50 36 Q 44 34 46 22 Z"
              />
              {/* Africa */}
              <path
                className="continent-land"
                d="M 46 38 Q 58 36 62 48 Q 60 64 54 72 Q 48 70 46 56 Q 44 46 46 38 Z"
              />
              {/* Asia */}
              <path
                className="continent-land"
                d="M 56 16 Q 74 12 88 20 Q 86 36 78 44 Q 68 46 62 38 Q 58 28 56 16 Z"
              />
              {/* Australia */}
              <path
                className="continent-land"
                d="M 80 66 Q 92 64 92 76 Q 86 82 78 78 Q 76 70 80 66 Z"
              />
              {/* Antarctica */}
              <path
                className="continent-land"
                d="M 6 92 Q 50 88 94 92 Q 80 97 20 97 Z"
              />
            </g>

            {/* Tactical Grid references */}
            <line x1="0" y1="20" x2="100" y2="20" className="grid-lat arctic" aria-hidden="true" />
            <line x1="0" y1="35" x2="100" y2="35" className="grid-lat tropic-cancer" aria-hidden="true" />
            <line x1="0" y1="50" x2="100" y2="50" className="grid-lat equator" aria-hidden="true" />
            <line x1="0" y1="65" x2="100" y2="65" className="grid-lat tropic-capricorn" aria-hidden="true" />
            <line x1="0" y1="80" x2="100" y2="80" className="grid-lat antarctic" aria-hidden="true" />
            <line x1="25" y1="0" x2="25" y2="100" className="grid-lon" aria-hidden="true" />
            <line x1="50" y1="0" x2="50" y2="100" className="grid-lon prime-meridian" aria-hidden="true" />
            <line x1="75" y1="0" x2="75" y2="100" className="grid-lon" aria-hidden="true" />

            {/* Future Geodesic Flight & Transit Arcs (Subtle Ghosted) */}
            {!disableJourneys && futureArcs && <path d={futureArcs} className="svg-trajectory-arc future" />}

            {/* Past Geodesic Flight & Transit Arcs (Darkened) */}
            {!disableJourneys && pastArcs && <path d={pastArcs} className="svg-trajectory-arc past" />}

            {/* Complete trajectory arc fallback */}
            {!disableJourneys && arcs && !pastArcs && <path d={arcs} className="svg-trajectory-arc" />}

            {/* Active Highlighted Journey Arc */}
            {!disableJourneys && activeSvgArc && (
              <path d={activeSvgArc} className="svg-active-journey-arc svg-active-route-pulse" />
            )}
          </svg>

          {/* SVG Cluster Pins */}
          {clusters.map((c) => {
            const isSelected = c.hasSelected;
            const isVisited = c.isVisited;
            const venueLabel = c.event.venueName || c.event.city;
            const verificationClass = c.isCatalogVenue
              ? "catalog-venue"
              : c.allVerified
                ? "verified"
                : "provisional";
            const pinAriaLabel = buildMapPinAriaLabel({
              rep: c.event,
              clusterCount: c.count,
              catalogRecordCount: c.catalogRecordCount,
              isSelected,
              disableJourneys,
            });
            return (
              <button
                key={c.clusterKey}
                type="button"
                className={`forensic-svg-pin ${isSelected ? "selected active-focus" : isVisited ? "visited" : "future-location"} ${verificationClass}`}
                style={{
                  left: c.offsetPxX ? `calc(${c.x}% + ${c.offsetPxX}px)` : `${c.x}%`,
                  top: c.offsetPxY ? `calc(${c.y}% + ${c.offsetPxY}px)` : `${c.y}%`,
                }}
                onClick={() => onSelect?.(c.event.id)}
                aria-label={pinAriaLabel}
                aria-pressed={isSelected}
              >
                <div className="svg-pin-wrapper">
                  <svg
                    className="svg-pin-graphic"
                    viewBox="0 0 24 32"
                    width={isSelected ? 24 : 18}
                    height={isSelected ? 30 : 24}
                    aria-hidden="true"
                  >
                    <path
                      d="M12 0C5.373 0 0 5.373 0 12c0 8.5 10.5 18.5 11.4 19.4.3.3.9.3 1.2 0C13.5 30.5 24 20.5 24 12c0-6.627-5.373-12-12-12z"
                      className="pin-body-shape"
                    />
                    <circle cx="12" cy="11.5" r="4" className="pin-dot-shape" />
                  </svg>
                  {isSelected && <span className="svg-pulse-wave" aria-hidden="true" />}
                </div>
                <div className="svg-pin-city" aria-hidden="true">
                  <span className="svg-venue-name">{venueLabel}</span>
                  {c.event.venueName && c.event.venueName !== c.event.city && (
                    <small className="svg-city-sub">{c.event.city}</small>
                  )}
                </div>
              </button>
            );
          })}

          {/* Active SVG Moving Transport Vehicle */}
          {activeJourney.isJourney && prevEvent && currEvent && (
            <div
              className="svg-moving-vehicle"
              style={{
                left: `${(project(prevEvent.latitude!, prevEvent.longitude!).x + project(currEvent.latitude!, currEvent.longitude!).x) / 2}%`,
                top: `${(project(prevEvent.latitude!, prevEvent.longitude!).y + project(currEvent.latitude!, currEvent.longitude!).y) / 2}%`,
              }}
              role="img"
              aria-label={activeJourney.description}
            >
              <div className="svg-vehicle-icon-wrap" aria-hidden="true">
                <span>{activeJourney.emoji}</span>
              </div>
              <div className="svg-vehicle-badge" aria-hidden="true">
                {activeJourney.label}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
