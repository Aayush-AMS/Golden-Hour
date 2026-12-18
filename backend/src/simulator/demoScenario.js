const Hospital = require("../models/Hospital");
const Emergency = require("../models/Emergency");
const { formatHospitalReadiness } = require("../services/hospitalReadiness");
const {
  registerIncident,
  dispatchIncident,
  acknowledgePreAlert,
  rejectPreAlert,
} = require("../services/emergencyService");
const {
  emitAmbulanceLocation,
  emitDemoUpdate,
  emitEmergencyStatus,
} = require("../sockets/socketServer");

const DEMO_AMBULANCE_ID = "AMB-DEMO-001";
const DEMO_ORIGIN = { lat: 19.086, lng: 72.908 }; // Ghatkopar East, Mumbai
const DEMO_EMERGENCY_TYPE = "cardiac";
const DEMO_DISCLAIMER =
  "SIMULATED DEMO — Controlled Ghatkopar cardiac scenario for Singularity 2.0 prototype demonstration only; NOT a real emergency or live traffic/hospital feed.";

const STEP_DEFINITIONS = [
  { key: "register", label: "Emergency Registration" },
  { key: "readiness", label: "Hospital Readiness Check" },
  { key: "ranking", label: "Explainable Hospital Ranking" },
  { key: "routing", label: "Route & ETA Calculation" },
  { key: "prealert", label: "Hospital Pre-Alert" },
  { key: "acknowledge", label: "Hospital Acknowledgement" },
  { key: "movement", label: "Ambulance Movement Simulation" },
  { key: "reject_reroute", label: "Hospital Rejection & Rerouting" },
];

const createInitialState = () => ({
  status: "idle", // idle | running | completed | error
  simulated: true,
  disclaimer: DEMO_DISCLAIMER,
  scenario: {
    label: "Ghatkopar Cardiac Emergency (SIMULATED)",
    locationName: "Ghatkopar East, Mumbai",
    origin: DEMO_ORIGIN,
    emergencyType: DEMO_EMERGENCY_TYPE,
    ambulanceId: DEMO_AMBULANCE_ID,
  },
  runId: 0,
  incidentId: null,
  primaryHospitalCode: null,
  primaryHospitalName: null,
  reroutedHospitalCode: null,
  reroutedHospitalName: null,
  currentLocation: null,
  activeRoute: null,
  recommendations: null,
  startedAt: null,
  completedAt: null,
  error: null,
  steps: STEP_DEFINITIONS.map((def, idx) => ({
    index: idx + 1,
    key: def.key,
    label: def.label,
    status: "pending", // pending | active | done | error
    detail: "",
    timestamp: null,
  })),
});

let demoState = createInitialState();
let activeRunCounter = 0;

const getDemoStatus = () => ({ ...demoState, steps: demoState.steps.map((s) => ({ ...s })) });

const publishState = () => {
  const snapshot = getDemoStatus();
  emitDemoUpdate(snapshot);
  return snapshot;
};

const setStep = (key, status, detail = "") => {
  const step = demoState.steps.find((s) => s.key === key);
  if (!step) return;
  step.status = status;
  if (detail) step.detail = detail;
  step.timestamp = new Date().toISOString();
  publishState();
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const assertActiveRun = (runId) => {
  if (activeRunCounter !== runId) {
    const err = new Error("DEMO_CANCELLED");
    err.isCancelled = true;
    throw err;
  }
};

const sampleRouteCoordinates = (route, maxPoints = 6, endFraction = 1) => {
  const coords = route?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) {
    return [];
  }
  const endIdx = Math.max(1, Math.min(coords.length - 1, Math.floor((coords.length - 1) * endFraction)));
  const count = Math.min(maxPoints, endIdx + 1);
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const idx = Math.round((i / Math.max(1, count - 1)) * endIdx);
    const [lng, lat] = coords[idx];
    points.push({ lat, lng, fraction: idx / Math.max(1, coords.length - 1) });
  }
  return points;
};

const moveAmbulanceAlongRoute = async ({
  runId,
  incidentId,
  route,
  destinationCode,
  destinationName,
  maxPoints,
  endFraction,
  stepDelayMs,
  phase,
}) => {
  const samples = sampleRouteCoordinates(route, maxPoints, endFraction);
  const totalDistKm = route?.distanceKm ?? 0;
  const totalEtaMin = route?.estimatedDurationMinutes ?? 0;

  for (let i = 0; i < samples.length; i += 1) {
    assertActiveRun(runId);
    const pt = samples[i];
    const progressPct = Math.round(pt.fraction * 100);
    const remainingRatio = Math.max(0, 1 - pt.fraction);
    const remainingDistanceKm = Number((totalDistKm * remainingRatio).toFixed(2));
    const remainingEtaMinutes = Number((totalEtaMin * remainingRatio).toFixed(1));

    await Emergency.updateOne(
      { incidentId },
      {
        $set: {
          currentLocation: { type: "Point", coordinates: [pt.lng, pt.lat] },
        },
      }
    );

    demoState.currentLocation = { lat: pt.lat, lng: pt.lng };
    const locPayload = {
      incidentId,
      ambulanceId: DEMO_AMBULANCE_ID,
      lat: pt.lat,
      lng: pt.lng,
      progressPct,
      remainingDistanceKm,
      remainingEtaMinutes,
      destinationCode,
      destinationName,
      phase,
      simulated: true,
      timestamp: new Date().toISOString(),
    };
    emitAmbulanceLocation(incidentId, locPayload);
    publishState();

    if (i < samples.length - 1) {
      await sleep(stepDelayMs);
    }
  }
};

const cleanupDemoIncidents = async () => {
  const deleted = await Emergency.deleteMany({ ambulanceId: DEMO_AMBULANCE_ID });
  return deleted.deletedCount || 0;
};

const runDemoSequence = async (runId, options = {}) => {
  const stepDelayMs = Number.isFinite(options.stepDelayMs) ? options.stepDelayMs : 1500;
  const moveDelayMs = Number.isFinite(options.moveDelayMs) ? options.moveDelayMs : 800;

  try {
    // Clean any previous demo incident so demo is strictly repeatable
    await cleanupDemoIncidents();
    assertActiveRun(runId);

    // Step 1: Emergency Registration (reuses registerIncident)
    setStep("register", "active", "Registering SIMULATED cardiac emergency at Ghatkopar East...");
    const reg = await registerIncident({
      ambulanceId: DEMO_AMBULANCE_ID,
      emergencyType: DEMO_EMERGENCY_TYPE,
      severity: "critical",
      location: DEMO_ORIGIN,
      trafficLevel: "heavy",
      patient: {
        ageGroup: "adult",
        sex: "male",
        bloodGroup: "O+",
        chiefComplaint: "SIMULATED DEMO: Acute chest pain at Ghatkopar East",
        vitals: {
          heartRate: 122,
          spo2: 91,
          bloodPressure: "152/96",
          gcsScore: 15,
          conscious: true,
        },
      },
    });
    assertActiveRun(runId);

    const { incident, recommendations } = reg;
    demoState.incidentId = incident.incidentId;
    demoState.currentLocation = DEMO_ORIGIN;
    setStep(
      "register",
      "done",
      `Registered ${incident.incidentId} (${DEMO_AMBULANCE_ID}) — minimal clinical data only (SIMULATED).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 2: Hospital Readiness Check (reuses Hospital model + formatHospitalReadiness)
    setStep("readiness", "active", "Checking Mumbai hospital readiness, beds, specialists & freshness...");
    const hospitalDocs = await Hospital.find({});
    const formatted = hospitalDocs.map((doc) => formatHospitalReadiness(doc));
    const acceptingCount = formatted.filter((h) => h.status === "accepting").length;
    const freshCount = formatted.filter((h) => !h.isStale).length;
    const staleCount = formatted.length - freshCount;
    setStep(
      "readiness",
      "done",
      `Checked ${formatted.length} hospitals (${acceptingCount} accepting, ${freshCount} fresh, ${staleCount} stale — SIMULATED capacity).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 3: Explainable Hospital Ranking (from matchHospitals)
    setStep("ranking", "active", "Scoring eligible cardiac hospitals and excluding ineligible ones...");
    if (!recommendations?.matches || recommendations.matches.length < 2) {
      throw new Error("Need at least 2 eligible cardiac hospitals in DB to run rejection/reroute demo.");
    }
    const top1 = recommendations.matches[0];
    const top2 = recommendations.matches[1];
    demoState.recommendations = recommendations;
    demoState.primaryHospitalCode = top1.hospital.code;
    demoState.primaryHospitalName = top1.hospital.shortName || top1.hospital.name;
    setStep(
      "ranking",
      "done",
      `Ranked top 3 of ${recommendations.eligibleCount} eligible (${recommendations.excludedCount} excluded). #1 ${demoState.primaryHospitalName} (score ${top1.totalScore}).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 4: Route & ETA Calculation (reuses OSRM route from matching engine)
    setStep("routing", "active", `Calculating route & SIMULATED traffic ETA to ${demoState.primaryHospitalName}...`);
    demoState.activeRoute = top1.route;
    setStep(
      "routing",
      "done",
      `${top1.route.provider}: ${top1.route.distanceKm} km, ETA ${top1.route.estimatedDurationMinutes} min (SIMULATED ${top1.route.trafficAdjustment?.level || "heavy"} traffic; OSRM has no live traffic).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 5: Hospital Pre-Alert (reuses dispatchIncident)
    setStep("prealert", "active", `Dispatching ambulance and sending pre-alert to ${demoState.primaryHospitalName}...`);
    const disp = await dispatchIncident(incident.incidentId, {
      hospitalIdOrCode: top1.hospital.code,
      trafficLevel: "heavy",
      notes: "SIMULATED DEMO: Prepare cath lab team and ICU bed.",
      actor: "SIMULATED_DEMO",
    });
    assertActiveRun(runId);
    demoState.activeRoute = disp.route || top1.route;
    setStep(
      "prealert",
      "done",
      `Pre-alert ${disp.preAlert.preAlertId} sent to ${demoState.primaryHospitalCode} (ETA ${disp.preAlert.etaMinutes ?? "?"} min) via Socket.IO.`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 6: Hospital Acknowledgement (reuses acknowledgePreAlert)
    setStep("acknowledge", "active", `Waiting for ${demoState.primaryHospitalName} ER acknowledgement...`);
    const ack = await acknowledgePreAlert(incident.incidentId, {
      hospitalIdOrCode: top1.hospital.code,
      respondedByRole: "SIMULATED_ER_DESK",
      assignedBay: "Cath Lab Bay 1 (SIMULATED)",
      notes: "SIMULATED DEMO: Team standing by for arrival.",
    });
    assertActiveRun(runId);
    setStep(
      "acknowledge",
      "done",
      `${demoState.primaryHospitalName} acknowledged ${ack.preAlert.preAlertId} (Bay: ${ack.preAlert.assignedBay}).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 7: Ambulance Movement Simulation along real OSRM polyline
    setStep(
      "movement",
      "active",
      `Simulating ambulance movement from Ghatkopar toward ${demoState.primaryHospitalName}...`
    );
    await moveAmbulanceAlongRoute({
      runId,
      incidentId: incident.incidentId,
      route: demoState.activeRoute,
      destinationCode: demoState.primaryHospitalCode,
      destinationName: demoState.primaryHospitalName,
      maxPoints: 6,
      endFraction: 0.55,
      stepDelayMs: moveDelayMs,
      phase: "en_route_primary",
    });
    assertActiveRun(runId);
    setStep(
      "movement",
      "done",
      `Simulated ambulance progressed 55% along OSRM route toward ${demoState.primaryHospitalName} (SIMULATED GPS).`
    );
    await sleep(stepDelayMs);
    assertActiveRun(runId);

    // Step 8: Hospital Rejection & Automatic Rerouting (reuses rejectPreAlert + autoReroute)
    setStep(
      "reject_reroute",
      "active",
      `Simulating sudden rejection from ${demoState.primaryHospitalName} & auto-rerouting...`
    );
    const rej = await rejectPreAlert(incident.incidentId, {
      hospitalIdOrCode: top1.hospital.code,
      reason: "SIMULATED DEMO: Cath lab occupied — emergency diversion required",
      respondedByRole: "SIMULATED_ER_DESK",
      autoReroute: true,
      trafficLevel: "heavy",
    });
    assertActiveRun(runId);

    const newHospCode = rej.incident.assignedHospital?.code || top2.hospital.code;
    const newHospName = rej.incident.assignedHospital?.shortName || top2.hospital.shortName;
    demoState.reroutedHospitalCode = newHospCode;
    demoState.reroutedHospitalName = newHospName;
    demoState.activeRoute = rej.reroute?.route || null;

    if (demoState.activeRoute) {
      await moveAmbulanceAlongRoute({
        runId,
        incidentId: incident.incidentId,
        route: demoState.activeRoute,
        destinationCode: newHospCode,
        destinationName: newHospName,
        maxPoints: 4,
        endFraction: 0.4,
        stepDelayMs: moveDelayMs,
        phase: "en_route_rerouted",
      });
    }
    assertActiveRun(runId);

    setStep(
      "reject_reroute",
      "done",
      `${demoState.primaryHospitalName} rejected (excluded); auto-rerouted to ${newHospName} (${newHospCode}), new pre-alert sent (ETA ${rej.reroute?.preAlert?.etaMinutes ?? "?"} min — SIMULATED).`
    );

    demoState.status = "completed";
    demoState.completedAt = new Date().toISOString();
    publishState();
  } catch (err) {
    if (err?.isCancelled) {
      return;
    }
    console.error("[Demo] Simulation error:", err.message);
    demoState.status = "error";
    demoState.error = err.message;
    const activeStep = demoState.steps.find((s) => s.status === "active");
    if (activeStep) {
      activeStep.status = "error";
      activeStep.detail = err.message;
      activeStep.timestamp = new Date().toISOString();
    }
    publishState();
  }
};

const startDemo = async (options = {}) => {
  activeRunCounter += 1;
  const runId = activeRunCounter;
  demoState = createInitialState();
  demoState.status = "running";
  demoState.runId = runId;
  demoState.startedAt = new Date().toISOString();

  const snapshot = publishState();

  // Execute asynchronously so HTTP responds immediately and Socket.IO streams live steps
  runDemoSequence(runId, options);
  return snapshot;
};

const resetDemo = async () => {
  activeRunCounter += 1;
  const removedIncidents = await cleanupDemoIncidents();
  demoState = createInitialState();
  const snapshot = publishState();
  emitEmergencyStatus(null, {
    event: "demo:reset",
    removedIncidents,
    simulated: true,
    updatedAt: new Date().toISOString(),
  });
  return { removedIncidents, state: snapshot };
};

module.exports = {
  DEMO_AMBULANCE_ID,
  DEMO_ORIGIN,
  startDemo,
  resetDemo,
  getDemoStatus,
};
