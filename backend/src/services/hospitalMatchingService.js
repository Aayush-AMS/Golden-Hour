const {
  DEFAULT_SCORING_WEIGHTS,
  RESOURCE_BENCHMARKS,
  SPECIALIST_BENCHMARK_COUNT,
  TRAUMA_LEVEL_SCORES,
  VALID_BLOOD_GROUPS,
  getEmergencyProfile,
} = require("../config/clinicalRequirements");
const { formatHospitalReadiness } = require("./hospitalReadiness");
const {
  getRoute,
  normalizeCoordinates,
  haversineDistanceMeters,
} = require("./routingService");

const TOP_RESULTS_LIMIT = 3;
const DEFAULT_MAX_ROUTE_CANDIDATES = 8;

const round1 = (num) => Math.round(num * 10) / 10;

const toSafeCount = (value) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;

const getAvailableResource = (hospital, resourceKey) => {
  const raw = hospital?.capacity?.[resourceKey]?.available;
  return toSafeCount(raw);
};

const getSpecialistCount = (hospital, specialistKey) => {
  const raw = hospital?.specialists?.[specialistKey];
  return toSafeCount(raw);
};

const getBloodUnits = (hospital, bloodGroup) => {
  const raw = hospital?.bloodAvailability?.[bloodGroup];
  return toSafeCount(raw);
};

const normalizeBloodGroup = (input) => {
  if (input === undefined || input === null || input === "") {
    return null;
  }
  const normalized = String(input)
    .trim()
    .toUpperCase()
    .replace(/\+/g, "_POS")
    .replace(/-/g, "_NEG");
  if (!VALID_BLOOD_GROUPS.includes(normalized)) {
    const err = new Error(
      `Invalid bloodGroup "${input}". Allowed: ${VALID_BLOOD_GROUPS.join(", ")}`
    );
    err.statusCode = 400;
    throw err;
  }
  return normalized;
};

/**
 * Evaluates hard/mandatory clinical eligibility rules.
 * Returns { eligible: boolean, failureReasons: string[], warnings: string[] }.
 */
const evaluateEligibility = (hospital, profile, options = {}) => {
  const { bloodGroup = null, requireBloodStock = false, excludeStale = false } =
    options;
  const failureReasons = [];
  const warnings = [];

  // Operational status
  const status = hospital?.status || "unknown";
  if (status === "closed" || status === "diverting") {
    failureReasons.push(`Hospital status is "${status}" and not accepting emergencies`);
  } else if (status === "unknown") {
    warnings.push("Hospital acceptance status is unknown");
  }

  // Location validity
  try {
    normalizeCoordinates(hospital?.location, "hospital location");
  } catch {
    failureReasons.push("Missing or invalid hospital coordinates");
  }

  // Optional stale exclusion
  if (excludeStale && hospital?.isStale) {
    failureReasons.push(
      `Hospital readiness data is stale (${hospital.staleAgeSeconds ?? "unknown"}s old)`
    );
  }

  // Mandatory clinical capabilities
  const capabilities = hospital?.capabilities || {};
  for (const cap of profile.mandatoryCapabilities || []) {
    if (capabilities[cap] !== true) {
      const state = capabilities[cap] === false ? "missing" : "unknown";
      failureReasons.push(`Mandatory capability "${cap}" is ${state}`);
    }
  }

  // Trauma level restriction
  if (
    Array.isArray(profile.allowedTraumaLevels) &&
    profile.allowedTraumaLevels.length > 0
  ) {
    const level = capabilities.traumaLevel;
    if (!level || !profile.allowedTraumaLevels.includes(level)) {
      failureReasons.push(
        `Trauma level "${level || "unknown"}" does not meet requirement (${profile.allowedTraumaLevels.join(", ")})`
      );
    }
  }

  // Mandatory resources (ICU beds, ER beds, ventilators)
  for (const [resourceKey, minRequired] of Object.entries(
    profile.mandatoryResources || {}
  )) {
    const available = getAvailableResource(hospital, resourceKey);
    if (available === null) {
      failureReasons.push(
        `Mandatory resource "${resourceKey}" availability is unknown`
      );
    } else if (available < minRequired) {
      failureReasons.push(
        `Insufficient ${resourceKey}: ${available} available (requires >= ${minRequired})`
      );
    }
  }

  // Mandatory specialists
  for (const [specKey, minRequired] of Object.entries(
    profile.mandatorySpecialists || {}
  )) {
    const count = getSpecialistCount(hospital, specKey);
    if (count === null) {
      failureReasons.push(
        `Mandatory specialist "${specKey}" availability is unknown`
      );
    } else if (count < minRequired) {
      failureReasons.push(
        `Insufficient ${specKey} specialists: ${count} on duty (requires >= ${minRequired})`
      );
    }
  }

  // Optional blood availability check
  if (bloodGroup) {
    const units = getBloodUnits(hospital, bloodGroup);
    const minUnits = profile.minBloodUnitsIfRequested || 1;
    if (units === null) {
      if (requireBloodStock) {
        failureReasons.push(`Blood stock for ${bloodGroup} is unknown`);
      } else {
        warnings.push(`Blood stock for ${bloodGroup} is unknown`);
      }
    } else if (units < minUnits) {
      if (requireBloodStock) {
        failureReasons.push(
          `Insufficient ${bloodGroup} blood stock: ${units} units (requires >= ${minUnits})`
        );
      } else {
        warnings.push(
          `Low ${bloodGroup} blood stock: ${units} units (recommended >= ${minUnits})`
        );
      }
    }
  }

  return {
    eligible: failureReasons.length === 0,
    failureReasons,
    warnings,
  };
};

const scoreClinicalCapabilities = (hospital, profile) => {
  const capabilities = hospital?.capabilities || {};
  const preferred = profile.preferredCapabilities || [];
  const preferredMet = preferred.filter((cap) => capabilities[cap] === true);
  const preferredRatio =
    preferred.length > 0 ? preferredMet.length / preferred.length : 1;

  const traumaLevel = capabilities.traumaLevel || "unknown";
  const traumaBonus = TRAUMA_LEVEL_SCORES[traumaLevel] ?? 0;

  // 60 base (all mandatory met) + up to 25 preferred + up to 15 trauma level
  const score = Math.min(100, 60 + preferredRatio * 25 + traumaBonus);

  const reasons = [
    `Meets all mandatory ${profile.label} requirements (${profile.mandatoryCapabilities.join(", ")})`,
  ];
  if (traumaLevel !== "unknown") {
    reasons.push(`Trauma level: ${traumaLevel}`);
  }
  if (preferredMet.length > 0) {
    reasons.push(
      `Preferred capabilities available: ${preferredMet.join(", ")}`
    );
  }

  return { score: round1(score), reasons };
};

const scoreIcuAndEquipment = (hospital, profile, bloodGroup) => {
  const resources = profile.preferredResources || [
    "icuBeds",
    "ventilators",
    "emergencyBeds",
  ];
  const parts = [];
  const reasons = [];
  const warnings = [];

  for (const key of resources) {
    const avail = getAvailableResource(hospital, key);
    if (avail === null) {
      parts.push(0);
      warnings.push(`${key} availability unknown`);
    } else {
      const benchmark = RESOURCE_BENCHMARKS[key] || 10;
      parts.push(Math.min(100, (avail / benchmark) * 100));
      reasons.push(`${key}: ${avail} available`);
    }
  }

  let score =
    parts.length > 0
      ? parts.reduce((sum, val) => sum + val, 0) / parts.length
      : 50;

  if (bloodGroup) {
    const units = getBloodUnits(hospital, bloodGroup);
    if (units !== null && units >= (profile.minBloodUnitsIfRequested || 1)) {
      reasons.push(`${bloodGroup} blood: ${units} units available`);
    } else if (units !== null) {
      score = Math.max(0, score - 10);
    }
  }

  return { score: round1(score), reasons, warnings };
};

const scoreSpecialists = (hospital, profile) => {
  const specs = profile.preferredSpecialists || [];
  if (specs.length === 0) {
    return { score: 100, reasons: ["No additional specialist preferences"], warnings: [] };
  }

  const parts = [];
  const details = [];
  const warnings = [];

  for (const key of specs) {
    const count = getSpecialistCount(hospital, key);
    if (count === null) {
      parts.push(0);
      warnings.push(`${key} specialist count unknown`);
    } else {
      parts.push(Math.min(100, (count / SPECIALIST_BENCHMARK_COUNT) * 100));
      details.push(`${key}: ${count}`);
    }
  }

  const score = parts.reduce((sum, val) => sum + val, 0) / parts.length;
  return {
    score: round1(score),
    reasons: details.length ? [`On-duty specialists — ${details.join(", ")}`] : [],
    warnings,
  };
};

const scoreTravelTime = (route) => {
  const etaMinutes = route?.estimatedDurationMinutes;
  if (typeof etaMinutes !== "number" || !Number.isFinite(etaMinutes) || etaMinutes < 0) {
    return {
      score: 0,
      reasons: [],
      warnings: ["Estimated travel time unavailable"],
    };
  }

  // <= 5 min => 100; linear decay down to 0 at 45 min
  const score = Math.max(0, Math.min(100, 100 - ((etaMinutes - 5) / 40) * 100));
  const modeLabel = route.isFallback
    ? "estimated via Haversine fallback"
    : `via ${route.provider}`;
  const trafficNote = route.trafficAdjustment?.isSimulated
    ? ` (includes SIMULATED ${route.trafficAdjustment.level} traffic adjustment)`
    : "";

  const reasons = [
    `ETA ${etaMinutes} min / ${route.distanceKm} km ${modeLabel}${trafficNote}`,
  ];
  const warnings = [];
  if (route.isFallback) {
    warnings.push(
      `Route fallback used (${route.fallbackReason || "OSRM unavailable"}); ETA confidence is reduced`
    );
  }

  return { score: round1(score), reasons, warnings };
};

const scoreFreshnessAndConfidence = (hospital, route) => {
  const warnings = [];
  const reasons = [];
  let score;

  if (!hospital?.lastUpdated || hospital.staleAgeSeconds === null) {
    score = 20;
    warnings.push("Hospital data timestamp is unknown; low confidence");
  } else if (hospital.isStale) {
    const thresholdSec = (hospital.staleThresholdMinutes || 5) * 60;
    const ratio = hospital.staleAgeSeconds / Math.max(thresholdSec, 1);
    score = Math.max(15, 45 - Math.min(30, (ratio - 1) * 6));
    warnings.push(
      `Stale readiness data (${Math.round(hospital.staleAgeSeconds / 60)} min old, threshold ${hospital.staleThresholdMinutes} min)`
    );
  } else {
    const thresholdSec = (hospital.staleThresholdMinutes || 5) * 60;
    const ratio = hospital.staleAgeSeconds / Math.max(thresholdSec, 1);
    score = 100 - Math.min(25, ratio * 25);
    reasons.push(
      `Fresh readiness data (updated ${hospital.staleAgeSeconds}s ago)`
    );
  }

  if (route?.isFallback) {
    score = Math.max(0, score - 15);
  }

  if (hospital?.isSimulatedData) {
    reasons.push("SIMULATED hospital capacity data (prototype demo)");
  }

  let confidenceLevel = "high";
  if (
    !hospital?.lastUpdated ||
    hospital.isStale ||
    route?.isFallback
  ) {
    confidenceLevel = "low";
  } else if (hospital?.isSimulatedData || route?.trafficAdjustment?.isSimulated) {
    confidenceLevel = "medium";
  }

  return {
    score: round1(score),
    confidenceLevel,
    reasons,
    warnings,
  };
};

const normalizeWeights = (customWeights = null) => {
  const merged = {
    ...DEFAULT_SCORING_WEIGHTS,
    ...(customWeights && typeof customWeights === "object" ? customWeights : {}),
  };
  const total = Object.values(merged).reduce((sum, w) => sum + (Number(w) || 0), 0);
  if (total <= 0) {
    return { ...DEFAULT_SCORING_WEIGHTS };
  }
  return merged;
};

/**
 * Matches hospitals for an emergency and returns the top 3 eligible matches
 * with explainable per-criterion scores, reasons, warnings, and exclusion summary.
 */
const matchHospitals = async ({
  ambulanceCoords,
  emergencyType,
  hospitals,
  bloodGroup = null,
  requireBloodStock = false,
  excludeStale = false,
  trafficLevel,
  isEmergency = true,
  limit = TOP_RESULTS_LIMIT,
  maxRouteCandidates = DEFAULT_MAX_ROUTE_CANDIDATES,
  weights = null,
  profileOverrides = null,
  routeFn = getRoute,
  nowMs = Date.now(),
}) => {
  const origin = normalizeCoordinates(ambulanceCoords, "ambulance coordinates");
  const profile = getEmergencyProfile(emergencyType, profileOverrides);
  const normalizedBloodGroup = normalizeBloodGroup(bloodGroup);
  const activeWeights = normalizeWeights(weights);
  const weightSum = Object.values(activeWeights).reduce((s, w) => s + w, 0);

  if (!Array.isArray(hospitals)) {
    throw new Error("hospitals must be an array");
  }

  const eligibleCandidates = [];
  const excludedHospitals = [];

  for (const rawHospital of hospitals) {
    const hospital = formatHospitalReadiness(rawHospital, nowMs);
    const check = evaluateEligibility(hospital, profile, {
      bloodGroup: normalizedBloodGroup,
      requireBloodStock,
      excludeStale,
    });

    if (!check.eligible) {
      excludedHospitals.push({
        code: hospital.code || "UNKNOWN",
        name: hospital.shortName || hospital.name || "Unknown Hospital",
        reasons: check.failureReasons,
      });
      continue;
    }

    const dest = normalizeCoordinates(hospital.location, "hospital location");
    const straightDistanceMeters = haversineDistanceMeters(origin, dest);
    eligibleCandidates.push({
      hospital,
      straightDistanceMeters,
      eligibilityWarnings: check.warnings,
    });
  }

  // Pre-rank by straight-line distance so we only request routes for top candidates
  eligibleCandidates.sort(
    (a, b) => a.straightDistanceMeters - b.straightDistanceMeters
  );
  const routedCandidates = eligibleCandidates.slice(
    0,
    Math.max(limit, maxRouteCandidates)
  );

  const scored = await Promise.all(
    routedCandidates.map(async ({ hospital, eligibilityWarnings }) => {
      let route;
      try {
        route = await routeFn(origin, hospital.location, {
          trafficLevel,
          isEmergency,
        });
      } catch (err) {
        route = {
          provider: "UNAVAILABLE",
          isFallback: true,
          fallbackReason: err.message,
          geometry: null,
          distanceMeters: null,
          distanceKm: null,
          estimatedDurationMinutes: null,
          trafficAdjustment: { isSimulated: true, liveTrafficAvailable: false },
        };
      }

      const clinical = scoreClinicalCapabilities(hospital, profile);
      const equipment = scoreIcuAndEquipment(
        hospital,
        profile,
        normalizedBloodGroup
      );
      const specialists = scoreSpecialists(hospital, profile);
      const travel = scoreTravelTime(route);
      const freshness = scoreFreshnessAndConfidence(hospital, route);

      const totalScore = round1(
        (clinical.score * activeWeights.clinicalCapabilities +
          equipment.score * activeWeights.icuAndEquipment +
          specialists.score * activeWeights.specialists +
          travel.score * activeWeights.travelTime +
          freshness.score * activeWeights.freshnessAndConfidence) /
          weightSum
      );

      const reasons = [
        ...clinical.reasons,
        ...travel.reasons,
        ...equipment.reasons,
        ...specialists.reasons,
        ...freshness.reasons,
      ];

      const warnings = [
        ...eligibilityWarnings,
        ...equipment.warnings,
        ...specialists.warnings,
        ...travel.warnings,
        ...freshness.warnings,
      ];

      return {
        hospital: {
          id: hospital._id || null,
          code: hospital.code,
          name: hospital.name,
          shortName: hospital.shortName,
          type: hospital.type,
          zone: hospital.zone,
          area: hospital.area,
          status: hospital.status,
          location: hospital.location,
          capacity: hospital.capacity,
          specialists: hospital.specialists,
          bloodAvailability: hospital.bloodAvailability,
          capabilities: hospital.capabilities,
          isSimulatedData: hospital.isSimulatedData,
          dataSource: hospital.dataSource,
          lastUpdated: hospital.lastUpdated,
          isStale: hospital.isStale,
          freshnessStatus: hospital.freshnessStatus,
          staleAgeSeconds: hospital.staleAgeSeconds,
        },
        route,
        totalScore,
        confidenceLevel: freshness.confidenceLevel,
        scoreBreakdown: {
          clinicalCapabilities: {
            score: clinical.score,
            weight: activeWeights.clinicalCapabilities,
          },
          icuAndEquipment: {
            score: equipment.score,
            weight: activeWeights.icuAndEquipment,
          },
          specialists: {
            score: specialists.score,
            weight: activeWeights.specialists,
          },
          travelTime: {
            score: travel.score,
            weight: activeWeights.travelTime,
          },
          freshnessAndConfidence: {
            score: freshness.score,
            weight: activeWeights.freshnessAndConfidence,
          },
        },
        reasons,
        warnings,
      };
    })
  );

  scored.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const etaA = a.route?.estimatedDurationMinutes ?? Number.POSITIVE_INFINITY;
    const etaB = b.route?.estimatedDurationMinutes ?? Number.POSITIVE_INFINITY;
    return etaA - etaB;
  });

  const topMatches = scored.slice(0, limit).map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));

  return {
    emergencyType: profile.type,
    emergencyLabel: profile.label,
    bloodGroup: normalizedBloodGroup,
    origin,
    weights: activeWeights,
    simulatedNotice:
      "Hospital capacity and traffic adjustments are SIMULATED for prototype demonstration. OSRM does NOT provide live traffic.",
    totalEvaluated: hospitals.length,
    eligibleCount: eligibleCandidates.length,
    excludedCount: excludedHospitals.length,
    matches: topMatches,
    excludedHospitals,
  };
};

module.exports = {
  matchHospitals,
  evaluateEligibility,
  scoreClinicalCapabilities,
  scoreIcuAndEquipment,
  scoreSpecialists,
  scoreTravelTime,
  scoreFreshnessAndConfidence,
  normalizeBloodGroup,
};
