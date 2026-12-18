const cron = require("node-cron");
const Hospital = require("../models/Hospital");
const { buildCapacityUpdatePayload } = require("../services/hospitalReadiness");
const { emitCapacityUpdate } = require("../sockets/socketServer");

const DEFAULT_CRON_SCHEDULE = "*/30 * * * * *";
const SIMULATOR_NOTE =
  "SIMULATED — updated by automated node-cron hospital readiness simulator for prototype demonstration only; NOT real-time hospital data.";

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

let cronTask = null;
let isTickRunning = false;

const randInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const pickRandomSubset = (items, minCount, maxCount) => {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = randInt(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Math.min(pool.length, randInt(minCount, maxCount));
  return pool.slice(0, count);
};

const computeSimulatedStatus = (hospital) => {
  if (hospital.status === "closed") {
    return "closed";
  }
  const icu = hospital.capacity.icuBeds;
  const er = hospital.capacity.emergencyBeds;
  const icuRatio = icu.total > 0 ? icu.available / icu.total : 0;
  const erRatio = er.total > 0 ? er.available / er.total : 0;

  if (icu.available === 0 && er.available <= 1) {
    return "diverting";
  }
  if (icuRatio < 0.1 || erRatio < 0.15) {
    return "busy";
  }
  return "accepting";
};

const applySimulatedDelta = (hospital, now) => {
  // Beds & equipment (ventilators)
  const icu = hospital.capacity.icuBeds;
  icu.available = clamp(icu.available + randInt(-2, 2), 0, icu.total);

  const er = hospital.capacity.emergencyBeds;
  er.available = clamp(er.available + randInt(-3, 3), 0, er.total);

  const vent = hospital.capacity.ventilators;
  vent.available = clamp(vent.available + randInt(-2, 2), 0, vent.total);

  // Rotate 2-3 specialist counts slightly
  for (const key of pickRandomSubset(SPECIALIST_KEYS, 2, 3)) {
    const current = hospital.specialists[key] ?? 0;
    hospital.specialists[key] = clamp(current + randInt(-1, 1), 0, 14);
  }

  // Rotate 1-2 blood unit counts slightly
  for (const key of pickRandomSubset(BLOOD_KEYS, 1, 2)) {
    const current = hospital.bloodAvailability[key] ?? 0;
    hospital.bloodAvailability[key] = clamp(current + randInt(-2, 2), 0, 80);
  }

  hospital.status = computeSimulatedStatus(hospital);
  hospital.isSimulatedData = true;
  hospital.dataSource = "SIMULATED_CRON_UPDATE";
  hospital.capacityNote = SIMULATOR_NOTE;
  hospital.lastUpdateSource = "simulator";
  hospital.lastSimulatedUpdate = now;
  hospital.lastUpdated = now;
};

const runSimulationTick = async () => {
  if (isTickRunning) {
    console.warn("[Simulator] Skipping tick: previous tick still running.");
    return { skipped: true, updatedCount: 0, hospitals: [] };
  }

  isTickRunning = true;
  try {
    const candidates = await Hospital.find({ status: { $ne: "closed" } });
    if (candidates.length === 0) {
      return { skipped: false, updatedCount: 0, hospitals: [] };
    }

    const batchSize = Math.min(candidates.length, 5);
    const selected = pickRandomSubset(candidates, Math.min(3, batchSize), batchSize);
    const now = new Date();
    const updatedHospitals = [];

    for (const hospital of selected) {
      applySimulatedDelta(hospital, now);
      await hospital.save();
      updatedHospitals.push(hospital);
    }

    const payload = buildCapacityUpdatePayload({
      source: "simulator",
      simulated: true,
      note: SIMULATOR_NOTE,
      updatedAt: now,
      hospitals: updatedHospitals,
    });

    const broadcasted = emitCapacityUpdate(payload);

    console.log(
      `[Simulator] [SIMULATED] Updated ${updatedHospitals.length} hospital(s) (${updatedHospitals
        .map((h) => h.code)
        .join(", ")}) | capacity:update broadcast: ${broadcasted ? "sent" : "skipped (no socket)"}`
    );

    return {
      skipped: false,
      updatedCount: updatedHospitals.length,
      broadcasted,
      payload,
    };
  } catch (err) {
    console.error(`[Simulator] Tick error: ${err.message}`);
    return { skipped: false, updatedCount: 0, error: err.message };
  } finally {
    isTickRunning = false;
  }
};

const startReadinessSimulator = () => {
  const enabled = String(process.env.ENABLE_SIMULATOR ?? "true").toLowerCase() !== "false";
  if (!enabled) {
    console.log("[Simulator] Disabled via ENABLE_SIMULATOR=false.");
    return null;
  }

  if (cronTask) {
    return cronTask;
  }

  const schedule = (process.env.SIMULATOR_CRON || DEFAULT_CRON_SCHEDULE).trim();
  if (!cron.validate(schedule)) {
    console.error(
      `[Simulator] Invalid SIMULATOR_CRON "${schedule}". Falling back to "${DEFAULT_CRON_SCHEDULE}".`
    );
  }
  const activeSchedule = cron.validate(schedule) ? schedule : DEFAULT_CRON_SCHEDULE;

  cronTask = cron.schedule(activeSchedule, () => {
    runSimulationTick();
  });

  console.log(
    `[Simulator] Started hospital readiness simulator (schedule: "${activeSchedule}", SIMULATED data).`
  );

  return cronTask;
};

const stopReadinessSimulator = () => {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
    console.log("[Simulator] Stopped hospital readiness simulator.");
  }
};

module.exports = {
  startReadinessSimulator,
  stopReadinessSimulator,
  runSimulationTick,
};
