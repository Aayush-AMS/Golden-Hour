/**
 * Configurable clinical requirements & scoring weights for the Golden Hour
 * hospital matching engine.
 *
 * Modify profiles or weights here without changing matching engine logic.
 */

const DEFAULT_SCORING_WEIGHTS = {
  clinicalCapabilities: 25,
  icuAndEquipment: 20,
  specialists: 15,
  travelTime: 25,
  freshnessAndConfidence: 15,
};

const RESOURCE_BENCHMARKS = {
  icuBeds: 10,
  emergencyBeds: 10,
  ventilators: 8,
};

const SPECIALIST_BENCHMARK_COUNT = 4;

const TRAUMA_LEVEL_SCORES = {
  "Level 1": 15,
  "Level 2": 10,
  "Level 3": 5,
  Basic: 0,
};

const VALID_BLOOD_GROUPS = [
  "A_POS",
  "A_NEG",
  "B_POS",
  "B_NEG",
  "AB_POS",
  "AB_NEG",
  "O_POS",
  "O_NEG",
];

const EMERGENCY_PROFILES = {
  cardiac: {
    label: "Cardiac Emergency / STEMI",
    mandatoryCapabilities: ["emergencyRoom24x7", "cathLab"],
    allowedTraumaLevels: ["Level 1", "Level 2", "Level 3", "Basic"],
    mandatoryResources: { emergencyBeds: 1 },
    mandatorySpecialists: { cardiology: 1 },
    preferredCapabilities: ["bloodBank24x7", "ctScan24x7", "ambulanceBay"],
    preferredResources: ["icuBeds", "ventilators", "emergencyBeds"],
    preferredSpecialists: ["cardiology", "criticalCare", "emergencyMedicine"],
    minBloodUnitsIfRequested: 2,
  },

  stroke: {
    label: "Acute Stroke",
    mandatoryCapabilities: ["emergencyRoom24x7", "ctScan24x7", "strokeUnit"],
    allowedTraumaLevels: ["Level 1", "Level 2", "Level 3", "Basic"],
    mandatoryResources: { emergencyBeds: 1 },
    mandatorySpecialists: { neurology: 1 },
    preferredCapabilities: ["mri24x7", "bloodBank24x7", "ambulanceBay"],
    preferredResources: ["icuBeds", "ventilators", "emergencyBeds"],
    preferredSpecialists: ["neurology", "criticalCare", "emergencyMedicine"],
    minBloodUnitsIfRequested: 1,
  },

  trauma: {
    label: "Major Trauma / Polytrauma",
    mandatoryCapabilities: [
      "emergencyRoom24x7",
      "ctScan24x7",
      "bloodBank24x7",
    ],
    allowedTraumaLevels: ["Level 1", "Level 2"],
    mandatoryResources: { emergencyBeds: 1, icuBeds: 1 },
    mandatorySpecialists: { traumaSurgery: 1 },
    preferredCapabilities: ["mri24x7", "ambulanceBay", "helipad"],
    preferredResources: ["icuBeds", "ventilators", "emergencyBeds"],
    preferredSpecialists: [
      "traumaSurgery",
      "orthopedics",
      "anesthesiology",
      "criticalCare",
    ],
    minBloodUnitsIfRequested: 4,
  },

  burn: {
    label: "Severe Burns",
    mandatoryCapabilities: [
      "emergencyRoom24x7",
      "burnUnit",
      "bloodBank24x7",
    ],
    allowedTraumaLevels: ["Level 1", "Level 2"],
    mandatoryResources: { emergencyBeds: 1, icuBeds: 1 },
    mandatorySpecialists: { burnCare: 1 },
    preferredCapabilities: ["ambulanceBay", "ctScan24x7"],
    preferredResources: ["icuBeds", "ventilators", "emergencyBeds"],
    preferredSpecialists: ["burnCare", "anesthesiology", "criticalCare"],
    minBloodUnitsIfRequested: 3,
  },

  pediatric: {
    label: "Pediatric Critical Emergency",
    mandatoryCapabilities: ["emergencyRoom24x7", "nicu"],
    allowedTraumaLevels: ["Level 1", "Level 2", "Level 3"],
    mandatoryResources: { emergencyBeds: 1 },
    mandatorySpecialists: { pediatrics: 1 },
    preferredCapabilities: ["ctScan24x7", "bloodBank24x7", "ambulanceBay"],
    preferredResources: ["icuBeds", "ventilators", "emergencyBeds"],
    preferredSpecialists: ["pediatrics", "emergencyMedicine", "criticalCare"],
    minBloodUnitsIfRequested: 2,
  },

  respiratory: {
    label: "Acute Respiratory Failure",
    mandatoryCapabilities: ["emergencyRoom24x7"],
    allowedTraumaLevels: ["Level 1", "Level 2", "Level 3", "Basic"],
    mandatoryResources: { ventilators: 1, icuBeds: 1 },
    mandatorySpecialists: { criticalCare: 1 },
    preferredCapabilities: ["ctScan24x7", "bloodBank24x7", "ambulanceBay"],
    preferredResources: ["ventilators", "icuBeds", "emergencyBeds"],
    preferredSpecialists: [
      "criticalCare",
      "anesthesiology",
      "emergencyMedicine",
    ],
    minBloodUnitsIfRequested: 1,
  },
};

const getEmergencyProfile = (emergencyType, customOverrides = null) => {
  const key = String(emergencyType || "").trim().toLowerCase();
  const baseProfile = EMERGENCY_PROFILES[key];

  if (!baseProfile) {
    const err = new Error(
      `Unsupported emergencyType "${emergencyType}". Supported: ${Object.keys(
        EMERGENCY_PROFILES
      ).join(", ")}`
    );
    err.statusCode = 400;
    throw err;
  }

  if (!customOverrides || typeof customOverrides !== "object") {
    return { type: key, ...baseProfile };
  }

  return {
    type: key,
    ...baseProfile,
    ...customOverrides,
    mandatoryResources: {
      ...baseProfile.mandatoryResources,
      ...(customOverrides.mandatoryResources || {}),
    },
    mandatorySpecialists: {
      ...baseProfile.mandatorySpecialists,
      ...(customOverrides.mandatorySpecialists || {}),
    },
  };
};

module.exports = {
  EMERGENCY_PROFILES,
  DEFAULT_SCORING_WEIGHTS,
  RESOURCE_BENCHMARKS,
  SPECIALIST_BENCHMARK_COUNT,
  TRAUMA_LEVEL_SCORES,
  VALID_BLOOD_GROUPS,
  getEmergencyProfile,
};
