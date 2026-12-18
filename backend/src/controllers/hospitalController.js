const mongoose = require("mongoose");
const Hospital = require("../models/Hospital");
const {
  formatHospitalReadiness,
  buildCapacityUpdatePayload,
  getStaleThresholdMinutes,
} = require("../services/hospitalReadiness");
const { emitCapacityUpdate } = require("../sockets/socketServer");

const VALID_STATUSES = ["accepting", "busy", "diverting", "closed"];
const BED_GROUPS = ["icuBeds", "emergencyBeds", "ventilators"];
const SPECIALIST_KEYS = [
  "emergencyMedicine",
  "traumaSurgery",
  "cardiology",
  "neurology",
  "orthopedics",
  "pediatrics",
  "burnCare",
  "anesthesiology",
  "criticalCare",
];
const BLOOD_KEYS = [
  "A_POS",
  "A_NEG",
  "B_POS",
  "B_NEG",
  "AB_POS",
  "AB_NEG",
  "O_POS",
  "O_NEG",
];

const SIMULATED_MANUAL_NOTE =
  "SIMULATED — manually updated for prototype demonstration only; NOT verified real-time hospital data.";
const MANUAL_NOTE =
  "Manual capacity update recorded via Golden Hour API.";

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const findHospitalByIdOrCode = async (idOrCode) => {
  const trimmed = String(idOrCode || "").trim();
  if (!trimmed) {
    return null;
  }

  if (mongoose.isValidObjectId(trimmed)) {
    const byId = await Hospital.findById(trimmed);
    if (byId) {
      return byId;
    }
  }

  return Hospital.findOne({ code: trimmed.toUpperCase() });
};

const assertNonNegativeInteger = (value, fieldLabel) => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw createHttpError(
      400,
      `${fieldLabel} must be a non-negative integer`
    );
  }
};

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getHospitals = async (req, res) => {
  const filter = {};
  if (req.query.zone) {
    filter.zone = req.query.zone;
  }
  if (req.query.status) {
    if (!VALID_STATUSES.includes(req.query.status)) {
      throw createHttpError(
        400,
        `Invalid status filter. Allowed: ${VALID_STATUSES.join(", ")}`
      );
    }
    filter.status = req.query.status;
  }

  const nowMs = Date.now();
  const docs = await Hospital.find(filter).sort({ code: 1 });
  let hospitals = docs.map((doc) => formatHospitalReadiness(doc, nowMs));

  if (req.query.stale === "true" || req.query.stale === "false") {
    const wantStale = req.query.stale === "true";
    hospitals = hospitals.filter((h) => h.isStale === wantStale);
  }

  const staleCount = hospitals.filter((h) => h.isStale).length;

  res.status(200).json({
    success: true,
    simulatedWarning:
      "Capacity, specialists, blood units, and status values are SIMULATED for prototype demonstration unless explicitly verified.",
    staleThresholdMinutes: getStaleThresholdMinutes(),
    count: hospitals.length,
    staleCount,
    data: hospitals,
  });
};

const getHospitalByIdOrCode = async (req, res) => {
  const hospital = await findHospitalByIdOrCode(req.params.idOrCode);
  if (!hospital) {
    throw createHttpError(
      404,
      `Hospital not found: ${req.params.idOrCode}`
    );
  }

  res.status(200).json({
    success: true,
    data: formatHospitalReadiness(hospital),
  });
};

const updateHospitalCapacity = async (req, res) => {
  if (!isPlainObject(req.body)) {
    throw createHttpError(400, "Request body must be a JSON object");
  }

  const hospital = await findHospitalByIdOrCode(req.params.idOrCode);
  if (!hospital) {
    throw createHttpError(
      404,
      `Hospital not found: ${req.params.idOrCode}`
    );
  }

  const { capacity, specialists, bloodAvailability, status, isSimulated, note } =
    req.body;
  let hasChanges = false;

  if (capacity !== undefined) {
    if (!isPlainObject(capacity)) {
      throw createHttpError(400, "capacity must be an object");
    }
    for (const [group, counts] of Object.entries(capacity)) {
      if (!BED_GROUPS.includes(group)) {
        throw createHttpError(
          400,
          `Unknown capacity field "${group}". Allowed: ${BED_GROUPS.join(", ")}`
        );
      }
      if (!isPlainObject(counts)) {
        throw createHttpError(400, `capacity.${group} must be an object`);
      }
      for (const [metric, value] of Object.entries(counts)) {
        if (metric !== "total" && metric !== "available") {
          throw createHttpError(
            400,
            `Unknown field "capacity.${group}.${metric}". Allowed: total, available`
          );
        }
        assertNonNegativeInteger(value, `capacity.${group}.${metric}`);
        hospital.capacity[group][metric] = value;
        hasChanges = true;
      }
    }
  }

  if (specialists !== undefined) {
    if (!isPlainObject(specialists)) {
      throw createHttpError(400, "specialists must be an object");
    }
    for (const [key, value] of Object.entries(specialists)) {
      if (!SPECIALIST_KEYS.includes(key)) {
        throw createHttpError(
          400,
          `Unknown specialist field "${key}". Allowed: ${SPECIALIST_KEYS.join(", ")}`
        );
      }
      assertNonNegativeInteger(value, `specialists.${key}`);
      hospital.specialists[key] = value;
      hasChanges = true;
    }
  }

  if (bloodAvailability !== undefined) {
    if (!isPlainObject(bloodAvailability)) {
      throw createHttpError(400, "bloodAvailability must be an object");
    }
    for (const [group, value] of Object.entries(bloodAvailability)) {
      if (!BLOOD_KEYS.includes(group)) {
        throw createHttpError(
          400,
          `Unknown bloodAvailability field "${group}". Allowed: ${BLOOD_KEYS.join(", ")}`
        );
      }
      assertNonNegativeInteger(value, `bloodAvailability.${group}`);
      hospital.bloodAvailability[group] = value;
      hasChanges = true;
    }
  }

  if (status !== undefined) {
    if (!VALID_STATUSES.includes(status)) {
      throw createHttpError(
        400,
        `Invalid status "${status}". Allowed: ${VALID_STATUSES.join(", ")}`
      );
    }
    hospital.status = status;
    hasChanges = true;
  }

  if (!hasChanges) {
    throw createHttpError(
      400,
      "No valid update fields provided. Supported: capacity, specialists, bloodAvailability, status"
    );
  }

  // Prototype safety: manual updates stay labelled SIMULATED unless explicitly set to false
  const simulatedFlag = isSimulated === undefined ? true : Boolean(isSimulated);
  const now = new Date();
  const customNote =
    typeof note === "string" && note.trim() ? note.trim() : null;

  hospital.isSimulatedData = simulatedFlag;
  hospital.dataSource = simulatedFlag
    ? "SIMULATED_MANUAL_UPDATE"
    : "MANUAL_UPDATE";
  hospital.capacityNote =
    customNote || (simulatedFlag ? SIMULATED_MANUAL_NOTE : MANUAL_NOTE);
  hospital.lastUpdateSource = "manual";
  hospital.lastUpdated = now;
  if (simulatedFlag) {
    hospital.lastSimulatedUpdate = now;
  }

  await hospital.save();

  const payload = buildCapacityUpdatePayload({
    source: "manual",
    simulated: simulatedFlag,
    note: hospital.capacityNote,
    updatedAt: now,
    hospitals: [hospital],
  });

  const broadcasted = emitCapacityUpdate(payload);

  res.status(200).json({
    success: true,
    broadcasted,
    event: "capacity:update",
    data: payload.hospitals[0],
  });
};

module.exports = {
  getHospitals,
  getHospitalByIdOrCode,
  updateHospitalCapacity,
};
