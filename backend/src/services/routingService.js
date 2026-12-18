const DEFAULT_OSRM_BASE_URL = "https://router.project-osrm.org";
const DEFAULT_OSRM_TIMEOUT_MS = 5000;

const ROAD_WINDING_FACTOR = 1.35;
const FALLBACK_AVG_SPEED_KMH = 28;
const EMERGENCY_DELAY_FACTOR = 0.75; // Simulated 25% reduction on congestion delay only

const TRAFFIC_DISCLAIMER =
  "OSRM does NOT provide live traffic data. Travel duration adjustments are SIMULATED for Singularity 2.0 prototype demonstration only.";

const SIMULATED_TRAFFIC_PROFILES = {
  low: { level: "low", multiplier: 1.05 },
  moderate: { level: "moderate", multiplier: 1.35 },
  heavy: { level: "heavy", multiplier: 1.65 },
  severe: { level: "severe", multiplier: 1.95 },
};

const createRoutingError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const isValidLngLat = (lng, lat) =>
  typeof lng === "number" &&
  typeof lat === "number" &&
  Number.isFinite(lng) &&
  Number.isFinite(lat) &&
  lng >= -180 &&
  lng <= 180 &&
  lat >= -90 &&
  lat <= 90;

/**
 * Accepts:
 * - { lat, lng } or { latitude, longitude }
 * - GeoJSON Point: { type: "Point", coordinates: [lng, lat] }
 * - Tuple array: [lng, lat] (GeoJSON order)
 */
const normalizeCoordinates = (input, label = "coordinates") => {
  let lng;
  let lat;

  if (Array.isArray(input) && input.length === 2) {
    [lng, lat] = input;
  } else if (input && typeof input === "object") {
    if (
      input.type === "Point" &&
      Array.isArray(input.coordinates) &&
      input.coordinates.length === 2
    ) {
      [lng, lat] = input.coordinates;
    } else if (input.lat !== undefined && input.lng !== undefined) {
      lat = Number(input.lat);
      lng = Number(input.lng);
    } else if (input.latitude !== undefined && input.longitude !== undefined) {
      lat = Number(input.latitude);
      lng = Number(input.longitude);
    }
  }

  if (!isValidLngLat(lng, lat)) {
    throw createRoutingError(
      400,
      `Invalid ${label}. Provide { lat, lng }, { latitude, longitude }, GeoJSON Point, or [lng, lat].`
    );
  }

  return { lat, lng };
};

const toRadians = (deg) => (deg * Math.PI) / 180;

const haversineDistanceMeters = (origin, destination) => {
  const EARTH_RADIUS_M = 6371000;
  const dLat = toRadians(destination.lat - origin.lat);
  const dLng = toRadians(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(origin.lat)) *
      Math.cos(toRadians(destination.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const getISTTimeInfo = (date = new Date()) => {
  // IST is fixed UTC+05:30 (no DST)
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const istDate = new Date(istMs);
  const hour = istDate.getUTCHours();
  const minute = istDate.getUTCMinutes();
  const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(
    2,
    "0"
  )} IST`;
  return { hour, minute, label };
};

const resolveSimulatedTrafficProfile = (requestedLevel, referenceDate) => {
  const ist = getISTTimeInfo(referenceDate);

  if (requestedLevel !== undefined && requestedLevel !== null) {
    const key = String(requestedLevel).trim().toLowerCase();
    const profile = SIMULATED_TRAFFIC_PROFILES[key];
    if (!profile) {
      throw createRoutingError(
        400,
        `Invalid trafficLevel "${requestedLevel}". Allowed: ${Object.keys(
          SIMULATED_TRAFFIC_PROFILES
        ).join(", ")}`
      );
    }
    return {
      ...profile,
      source: "SIMULATED_OVERRIDE",
      referenceTimeIST: ist.label,
    };
  }

  let level = "moderate";
  if (ist.hour >= 22 || ist.hour < 7) {
    level = "low";
  } else if (ist.hour === 7 || (ist.hour >= 11 && ist.hour < 17)) {
    level = "moderate";
  } else if (ist.hour >= 17 && ist.hour < 20) {
    level = "severe";
  } else {
    level = "heavy";
  }

  return {
    ...SIMULATED_TRAFFIC_PROFILES[level],
    source: "SIMULATED_TIME_PROFILE",
    referenceTimeIST: ist.label,
  };
};

const applySimulatedTraffic = (
  baseDurationSeconds,
  { trafficLevel, isEmergency = true, referenceDate = new Date() } = {}
) => {
  const profile = resolveSimulatedTrafficProfile(trafficLevel, referenceDate);
  const safeBase = Math.max(0, Number(baseDurationSeconds) || 0);
  const rawDelay = safeBase * (profile.multiplier - 1);
  const effectiveDelay = isEmergency ? rawDelay * EMERGENCY_DELAY_FACTOR : rawDelay;
  const estimatedDurationSeconds = Math.round(safeBase + effectiveDelay);
  const addedSeconds = Math.max(0, estimatedDurationSeconds - Math.round(safeBase));
  const effectiveMultiplier =
    safeBase > 0
      ? Number((estimatedDurationSeconds / safeBase).toFixed(2))
      : profile.multiplier;

  return {
    baseDurationSeconds: Math.round(safeBase),
    baseDurationMinutes: Number((safeBase / 60).toFixed(1)),
    estimatedDurationSeconds,
    estimatedDurationMinutes: Number((estimatedDurationSeconds / 60).toFixed(1)),
    trafficAdjustment: {
      isSimulated: true,
      liveTrafficAvailable: false,
      disclaimer: TRAFFIC_DISCLAIMER,
      level: profile.level,
      baseMultiplier: profile.multiplier,
      emergencyPriorityApplied: Boolean(isEmergency),
      effectiveMultiplier,
      addedSeconds,
      addedMinutes: Number((addedSeconds / 60).toFixed(1)),
      referenceTimeIST: profile.referenceTimeIST,
      source: profile.source,
    },
  };
};

const buildFallbackRoute = (origin, destination, reason) => {
  const straightMeters = haversineDistanceMeters(origin, destination);
  const estimatedDistanceMeters = Math.round(straightMeters * ROAD_WINDING_FACTOR);
  const speedMetersPerSec = (FALLBACK_AVG_SPEED_KMH * 1000) / 3600;
  const baseDurationSeconds = Math.round(
    estimatedDistanceMeters / speedMetersPerSec
  );

  return {
    provider: "HAVERSINE_FALLBACK",
    isFallback: true,
    fallbackReason: reason,
    geometry: {
      type: "LineString",
      coordinates: [
        [origin.lng, origin.lat],
        [destination.lng, destination.lat],
      ],
    },
    distanceMeters: estimatedDistanceMeters,
    baseDurationSeconds,
  };
};

const fetchOsrmRoute = async (origin, destination) => {
  const baseUrl = (process.env.OSRM_BASE_URL || DEFAULT_OSRM_BASE_URL).replace(
    /\/+$/,
    ""
  );
  const timeoutMs = Number(process.env.OSRM_TIMEOUT_MS) || DEFAULT_OSRM_TIMEOUT_MS;
  const url = `${baseUrl}/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=false`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    if (!data || data.code !== "Ok" || !Array.isArray(data.routes) || !data.routes[0]) {
      const code = data?.code || "InvalidResponse";
      const detail = data?.message ? `: ${data.message}` : "";
      throw new Error(`OSRM returned ${code}${detail}`);
    }

    const route = data.routes[0];
    if (
      !route.geometry ||
      route.geometry.type !== "LineString" ||
      !Array.isArray(route.geometry.coordinates)
    ) {
      throw new Error("OSRM response missing valid GeoJSON LineString geometry");
    }

    return {
      provider: "OSRM",
      isFallback: false,
      fallbackReason: null,
      geometry: route.geometry,
      distanceMeters: Math.round(route.distance),
      baseDurationSeconds: Math.round(route.duration),
    };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`OSRM request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Reusable routing helper accepting ambulance and hospital coordinates.
 * Never claims live traffic — applies a clearly labelled SIMULATED traffic adjustment.
 * Falls back gracefully to a Haversine estimate if OSRM fails (unless allowFallback: false).
 */
const getRoute = async (ambulanceCoords, hospitalCoords, options = {}) => {
  const origin = normalizeCoordinates(ambulanceCoords, "ambulance coordinates");
  const destination = normalizeCoordinates(hospitalCoords, "hospital coordinates");
  const {
    trafficLevel,
    isEmergency = true,
    allowFallback = true,
    referenceDate = new Date(),
  } = options;

  // Validate trafficLevel early so invalid input returns 400 before calling OSRM
  if (trafficLevel !== undefined && trafficLevel !== null) {
    resolveSimulatedTrafficProfile(trafficLevel, referenceDate);
  }

  let routeResult;
  try {
    routeResult = await fetchOsrmRoute(origin, destination);
  } catch (err) {
    if (!allowFallback) {
      const serviceErr = createRoutingError(
        502,
        `Routing service unavailable: ${err.message}`
      );
      throw serviceErr;
    }
    console.warn(
      `[Routing] OSRM unavailable (${err.message}). Using Haversine fallback estimate.`
    );
    routeResult = buildFallbackRoute(origin, destination, err.message);
  }

  const adjusted = applySimulatedTraffic(routeResult.baseDurationSeconds, {
    trafficLevel,
    isEmergency,
    referenceDate,
  });

  return {
    origin,
    destination,
    geometry: routeResult.geometry,
    distanceMeters: routeResult.distanceMeters,
    distanceKm: Number((routeResult.distanceMeters / 1000).toFixed(2)),
    ...adjusted,
    provider: routeResult.provider,
    isFallback: routeResult.isFallback,
    fallbackReason: routeResult.fallbackReason,
  };
};

module.exports = {
  getRoute,
  normalizeCoordinates,
  haversineDistanceMeters,
  applySimulatedTraffic,
  SIMULATED_TRAFFIC_PROFILES,
  TRAFFIC_DISCLAIMER,
};
