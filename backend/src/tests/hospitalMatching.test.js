const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { matchHospitals } = require("../services/hospitalMatchingService");

const NOW = new Date("2026-12-18T16:15:00.000Z");
const NOW_MS = NOW.getTime();
const STALE_DATE = new Date(NOW_MS - 20 * 60 * 1000);
const BANDRA = { lat: 19.0544, lng: 72.8402 };

const makeHospital = (overrides = {}) => ({
  code: "TEST-001",
  name: "Test Hospital",
  shortName: "Test Hosp",
  type: "private",
  zone: "Central Mumbai",
  area: "Parel",
  status: "accepting",
  location: { type: "Point", coordinates: [72.8418, 19.0017] },
  isSimulatedData: true,
  dataSource: "SIMULATED_PROTOTYPE_DATA",
  lastUpdated: NOW,
  capacity: {
    icuBeds: { total: 40, available: 10 },
    emergencyBeds: { total: 30, available: 10 },
    ventilators: { total: 20, available: 8 },
  },
  specialists: {
    emergencyMedicine: 5,
    traumaSurgery: 4,
    cardiology: 4,
    neurology: 4,
    orthopedics: 3,
    pediatrics: 4,
    burnCare: 2,
    anesthesiology: 5,
    criticalCare: 5,
  },
  bloodAvailability: {
    A_POS: 20,
    A_NEG: 5,
    B_POS: 20,
    B_NEG: 5,
    AB_POS: 10,
    AB_NEG: 3,
    O_POS: 30,
    O_NEG: 8,
  },
  capabilities: {
    traumaLevel: "Level 1",
    emergencyRoom24x7: true,
    cathLab: true,
    strokeUnit: true,
    burnUnit: true,
    nicu: true,
    ctScan24x7: true,
    mri24x7: true,
    bloodBank24x7: true,
    dialysis: true,
    ambulanceBay: true,
    helipad: false,
  },
  ...overrides,
});

// Deterministic fake route function for fast, offline tests
const createFakeRouteFn = (etaByCoordKey = {}, { isFallback = false } = {}) => {
  return async (origin, destination) => {
    const key = `${destination.coordinates[0]},${destination.coordinates[1]}`;
    const eta = etaByCoordKey[key] ?? 12;
    return {
      origin,
      destination: { lat: destination.coordinates[1], lng: destination.coordinates[0] },
      geometry: {
        type: "LineString",
        coordinates: [
          [origin.lng, origin.lat],
          [destination.coordinates[0], destination.coordinates[1]],
        ],
      },
      distanceMeters: eta * 400,
      distanceKm: Number(((eta * 400) / 1000).toFixed(2)),
      baseDurationSeconds: eta * 45,
      baseDurationMinutes: Number(((eta * 45) / 60).toFixed(1)),
      estimatedDurationSeconds: eta * 60,
      estimatedDurationMinutes: eta,
      trafficAdjustment: {
        isSimulated: true,
        liveTrafficAvailable: false,
        level: "moderate",
      },
      provider: isFallback ? "HAVERSINE_FALLBACK" : "OSRM",
      isFallback,
      fallbackReason: isFallback ? "Simulated timeout" : null,
    };
  };
};

describe("Hospital Matching Engine", () => {
  it("cardiac: excludes hospitals without cathLab or cardiology and returns top 3", async () => {
    const hospitals = [
      makeHospital({ code: "H-NO-CATH", capabilities: { ...makeHospital().capabilities, cathLab: false } }),
      makeHospital({ code: "H-NO-CARD", specialists: { ...makeHospital().specialists, cardiology: 0 } }),
      makeHospital({ code: "H-BEST", location: { type: "Point", coordinates: [72.835, 19.05] } }),
      makeHospital({ code: "H-SECOND", location: { type: "Point", coordinates: [72.838, 19.04] } }),
      makeHospital({ code: "H-THIRD", location: { type: "Point", coordinates: [72.842, 19.02] } }),
      makeHospital({ code: "H-FOURTH", location: { type: "Point", coordinates: [72.85, 18.95] } }),
    ];

    const routeFn = createFakeRouteFn({
      "72.835,19.05": 6,
      "72.838,19.04": 10,
      "72.842,19.02": 18,
      "72.85,18.95": 35,
    });

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "cardiac",
      hospitals,
      routeFn,
      nowMs: NOW_MS,
    });

    assert.equal(result.matches.length, 3);
    assert.equal(result.eligibleCount, 4);
    assert.equal(result.excludedCount, 2);
    assert.deepEqual(
      result.matches.map((m) => m.hospital.code),
      ["H-BEST", "H-SECOND", "H-THIRD"]
    );
    assert.equal(result.matches[0].rank, 1);
    assert.ok(result.matches[0].totalScore > result.matches[1].totalScore);
    assert.ok(result.matches[0].scoreBreakdown.travelTime);
    assert.ok(result.matches[0].reasons.length > 0);
  });

  it("stroke: excludes hospitals missing strokeUnit, ctScan24x7, or neurology", async () => {
    const hospitals = [
      makeHospital({ code: "S-OK" }),
      makeHospital({ code: "S-NO-UNIT", capabilities: { ...makeHospital().capabilities, strokeUnit: false } }),
      makeHospital({ code: "S-NO-CT", capabilities: { ...makeHospital().capabilities, ctScan24x7: false } }),
      makeHospital({ code: "S-NO-NEURO", specialists: { ...makeHospital().specialists, neurology: 0 } }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "stroke",
      hospitals,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });

    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matches[0].hospital.code, "S-OK");
    assert.equal(result.excludedCount, 3);
  });

  it("trauma: enforces traumaLevel Level 1/2, blood bank, ICU beds, and traumaSurgery", async () => {
    const hospitals = [
      makeHospital({ code: "T-L1" }),
      makeHospital({ code: "T-L3", capabilities: { ...makeHospital().capabilities, traumaLevel: "Level 3" } }),
      makeHospital({ code: "T-NO-ICU", capacity: { ...makeHospital().capacity, icuBeds: { total: 20, available: 0 } } }),
      makeHospital({ code: "T-NO-BB", capabilities: { ...makeHospital().capabilities, bloodBank24x7: false } }),
      makeHospital({ code: "T-NO-SURG", specialists: { ...makeHospital().specialists, traumaSurgery: 0 } }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "trauma",
      hospitals,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });

    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matches[0].hospital.code, "T-L1");
    assert.equal(result.excludedCount, 4);
  });

  it("burn: excludes hospitals lacking burnUnit or burnCare specialist", async () => {
    const hospitals = [
      makeHospital({ code: "B-OK" }),
      makeHospital({ code: "B-NO-UNIT", capabilities: { ...makeHospital().capabilities, burnUnit: false } }),
      makeHospital({ code: "B-NO-SPEC", specialists: { ...makeHospital().specialists, burnCare: 0 } }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "burn",
      hospitals,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });

    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matches[0].hospital.code, "B-OK");
    assert.equal(result.excludedCount, 2);
  });

  it("pediatric: excludes hospitals without nicu or pediatrics", async () => {
    const hospitals = [
      makeHospital({ code: "P-OK" }),
      makeHospital({ code: "P-NO-NICU", capabilities: { ...makeHospital().capabilities, nicu: false } }),
      makeHospital({ code: "P-NO-PED", specialists: { ...makeHospital().specialists, pediatrics: 0 } }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "pediatric",
      hospitals,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });

    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matches[0].hospital.code, "P-OK");
  });

  it("respiratory: excludes hospitals with 0 ventilators or 0 criticalCare", async () => {
    const hospitals = [
      makeHospital({ code: "R-OK" }),
      makeHospital({ code: "R-NO-VENT", capacity: { ...makeHospital().capacity, ventilators: { total: 10, available: 0 } } }),
      makeHospital({ code: "R-NO-CC", specialists: { ...makeHospital().specialists, criticalCare: 0 } }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "respiratory",
      hospitals,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });

    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matches[0].hospital.code, "R-OK");
  });

  it("handles stale data, unknown fields, and fallback routing safely", async () => {
    const hospitals = [
      makeHospital({ code: "FRESH-OK", lastUpdated: NOW }),
      makeHospital({ code: "STALE-OK", lastUpdated: STALE_DATE }),
      makeHospital({
        code: "UNKNOWN-CAP",
        capabilities: { emergencyRoom24x7: true, traumaLevel: "Level 1" }, // cathLab unknown
      }),
      makeHospital({
        code: "MISSING-LOC",
        location: null,
      }),
      makeHospital({
        code: "DIVERTING",
        status: "diverting",
      }),
    ];

    const result = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "cardiac",
      hospitals,
      routeFn: createFakeRouteFn({}, { isFallback: true }),
      nowMs: NOW_MS,
    });

    // FRESH-OK and STALE-OK eligible; UNKNOWN-CAP, MISSING-LOC, DIVERTING excluded
    assert.equal(result.eligibleCount, 2);
    assert.equal(result.excludedCount, 3);
    assert.equal(result.matches[0].hospital.code, "FRESH-OK");
    assert.equal(result.matches[0].confidenceLevel, "low"); // fallback route lowers confidence
    assert.ok(result.matches[0].warnings.some((w) => /fallback/i.test(w)));
    assert.ok(result.matches[1].warnings.some((w) => /stale/i.test(w)));
    assert.ok(
      result.matches[0].scoreBreakdown.freshnessAndConfidence.score >
        result.matches[1].scoreBreakdown.freshnessAndConfidence.score
    );
  });

  it("supports blood group warnings vs strict requireBloodStock exclusion and excludeStale", async () => {
    const hospitals = [
      makeHospital({ code: "BLOOD-OK", bloodAvailability: { ...makeHospital().bloodAvailability, O_NEG: 6 } }),
      makeHospital({ code: "BLOOD-LOW", bloodAvailability: { ...makeHospital().bloodAvailability, O_NEG: 1 } }),
      makeHospital({ code: "OLD-DATA", lastUpdated: STALE_DATE }),
    ];

    const soft = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "trauma",
      hospitals,
      bloodGroup: "O-",
      requireBloodStock: false,
      excludeStale: true,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });
    assert.equal(soft.eligibleCount, 2); // OLD-DATA excluded; BLOOD-LOW warned
    assert.equal(soft.matches[0].hospital.code, "BLOOD-OK");
    assert.ok(soft.matches[1].warnings.some((w) => /O_NEG/i.test(w)));

    const strict = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "trauma",
      hospitals,
      bloodGroup: "O_NEG",
      requireBloodStock: true,
      excludeStale: true,
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });
    assert.equal(strict.eligibleCount, 1);
    assert.equal(strict.matches[0].hospital.code, "BLOOD-OK");
  });

  it("rejects unsupported emergencyType with 400 and honors custom profileOverrides", async () => {
    await assert.rejects(
      () =>
        matchHospitals({
          ambulanceCoords: BANDRA,
          emergencyType: "alien_attack",
          hospitals: [makeHospital()],
          routeFn: createFakeRouteFn(),
        }),
      (err) => err.statusCode === 400
    );

    const custom = await matchHospitals({
      ambulanceCoords: BANDRA,
      emergencyType: "cardiac",
      hospitals: [
        makeHospital({ code: "WITH-HELI", capabilities: { ...makeHospital().capabilities, helipad: true } }),
        makeHospital({ code: "NO-HELI", capabilities: { ...makeHospital().capabilities, helipad: false } }),
      ],
      profileOverrides: { mandatoryCapabilities: ["emergencyRoom24x7", "cathLab", "helipad"] },
      routeFn: createFakeRouteFn(),
      nowMs: NOW_MS,
    });
    assert.equal(custom.eligibleCount, 1);
    assert.equal(custom.matches[0].hospital.code, "WITH-HELI");
  });
});
