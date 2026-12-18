const crypto = require("crypto");
const mongoose = require("mongoose");
const Hospital = require("../models/Hospital");
const Emergency = require("../models/Emergency");
const { getEmergencyProfile } = require("../config/clinicalRequirements");
const {
  matchHospitals,
  normalizeBloodGroup,
} = require("./hospitalMatchingService");
const { getRoute, normalizeCoordinates } = require("./routingService");
const {
  emitPreAlertEvent,
  emitEmergencyStatus,
} = require("../sockets/socketServer");

const TERMINAL_INCIDENT_STATUSES = ["handover_complete", "cancelled"];
const VALID_STATUS_TRANSITIONS = ["arrived", "handover_complete", "cancelled"];

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const generateIncidentId = () => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `GH-${datePart}-${randPart}`;
};

const generatePreAlertId = () => {
  const randPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `PA-${randPart}`;
};

const sanitizeMinimalPatient = (raw = {}) => {
  const input = raw && typeof raw === "object" ? raw : {};
  const vitalsInput =
    input.vitals && typeof input.vitals === "object" ? input.vitals : {};

  return {
    ageGroup: input.ageGroup || "unknown",
    sex: input.sex || "unknown",
    bloodGroup: normalizeBloodGroup(input.bloodGroup),
    chiefComplaint:
      typeof input.chiefComplaint === "string"
        ? input.chiefComplaint.trim().slice(0, 200)
        : "",
    vitals: {
      heartRate:
        typeof vitalsInput.heartRate === "number" ? vitalsInput.heartRate : null,
      spo2: typeof vitalsInput.spo2 === "number" ? vitalsInput.spo2 : null,
      bloodPressure:
        typeof vitalsInput.bloodPressure === "string"
          ? vitalsInput.bloodPressure.trim().slice(0, 20)
          : null,
      gcsScore:
        typeof vitalsInput.gcsScore === "number" ? vitalsInput.gcsScore : null,
      conscious:
        typeof vitalsInput.conscious === "boolean"
          ? vitalsInput.conscious
          : null,
    },
  };
};

const deriveRequiredResources = (profile, patient, custom = null) => {
  const base = {
    capabilities: [...(profile.mandatoryCapabilities || [])],
    resources: Object.keys(profile.mandatoryResources || {}),
    specialists: Object.keys(profile.mandatorySpecialists || {}),
    bloodGroup: patient?.bloodGroup || null,
  };

  if (!custom || typeof custom !== "object") {
    return base;
  }

  return {
    capabilities: Array.isArray(custom.capabilities)
      ? [...new Set([...base.capabilities, ...custom.capabilities])]
      : base.capabilities,
    resources: Array.isArray(custom.resources)
      ? [...new Set([...base.resources, ...custom.resources])]
      : base.resources,
    specialists: Array.isArray(custom.specialists)
      ? [...new Set([...base.specialists, ...custom.specialists])]
      : base.specialists,
    bloodGroup: custom.bloodGroup
      ? normalizeBloodGroup(custom.bloodGroup)
      : base.bloodGroup,
  };
};

const buildStatusSummary = (incident) => ({
  incidentId: incident.incidentId,
  ambulanceId: incident.ambulanceId,
  emergencyType: incident.emergencyType,
  severity: incident.severity,
  status: incident.status,
  preAlertStatus: incident.preAlertStatus,
  activePreAlertId: incident.activePreAlertId,
  assignedHospitalCode: incident.assignedHospital?.code || null,
  assignedHospitalName: incident.assignedHospital?.shortName || null,
  rerouteCount: incident.rerouteCount,
  updatedAt: new Date().toISOString(),
});

const buildPreAlertSocketPayload = (incident, preAlert, eventType) => ({
  event: eventType,
  incidentId: incident.incidentId,
  ambulanceId: incident.ambulanceId,
  emergencyType: incident.emergencyType,
  severity: incident.severity,
  incidentStatus: incident.status,
  preAlert: {
    preAlertId: preAlert.preAlertId,
    hospitalCode: preAlert.hospitalCode,
    hospitalName: preAlert.hospitalName,
    status: preAlert.status,
    sentAt: preAlert.sentAt,
    respondedAt: preAlert.respondedAt,
    respondedByRole: preAlert.respondedByRole,
    assignedBay: preAlert.assignedBay,
    responseNote: preAlert.responseNote,
    rejectionReason: preAlert.rejectionReason,
    etaMinutes: preAlert.etaMinutes,
    estimatedArrivalAt: preAlert.estimatedArrivalAt,
    distanceKm: preAlert.distanceKm,
    routeProvider: preAlert.routeProvider,
    isFallbackRoute: preAlert.isFallbackRoute,
    trafficIsSimulated: preAlert.trafficIsSimulated,
    trafficLevel: preAlert.trafficLevel,
    matchScore: preAlert.matchScore,
    matchConfidence: preAlert.matchConfidence,
    patientSummary: preAlert.patientSummary,
    requiredResources: preAlert.requiredResources,
    notes: preAlert.notes,
  },
  disclaimer:
    "Prototype alert using SIMULATED hospital readiness and/or traffic estimates. OSRM does NOT provide live traffic.",
});

const findHospitalByIdOrCode = async (idOrCode) => {
  const trimmed = String(idOrCode || "").trim();
  if (!trimmed) return null;
  if (mongoose.isValidObjectId(trimmed)) {
    const byId = await Hospital.findById(trimmed);
    if (byId) return byId;
  }
  return Hospital.findOne({ code: trimmed.toUpperCase() });
};

const findEmergencyByIncidentId = async (incidentId) => {
  const trimmed = String(incidentId || "").trim();
  if (!trimmed) {
    throw createHttpError(400, "incidentId is required");
  }
  let doc = null;
  if (mongoose.isValidObjectId(trimmed)) {
    doc = await Emergency.findById(trimmed);
  }
  if (!doc) {
    doc = await Emergency.findOne({ incidentId: trimmed.toUpperCase() });
  }
  if (!doc) {
    throw createHttpError(404, `Emergency incident not found: ${incidentId}`);
  }
  return doc;
};

const getActivePreAlert = (incident) => {
  if (!incident.activePreAlertId) return null;
  return (
    incident.preAlerts.find((p) => p.preAlertId === incident.activePreAlertId) ||
    null
  );
};

const assertNotTerminal = (incident) => {
  if (TERMINAL_INCIDENT_STATUSES.includes(incident.status)) {
    throw createHttpError(
      409,
      `Incident ${incident.incidentId} is already "${incident.status}" and cannot be modified`
    );
  }
};

const assignHospitalAndSendPreAlert = async ({
  incident,
  hospitalDoc,
  route,
  matchScore = null,
  matchConfidence = null,
  notes = null,
  isReroute = false,
  actor = "dispatcher",
}) => {
  const now = new Date();
  const etaMinutes =
    typeof route?.estimatedDurationMinutes === "number"
      ? route.estimatedDurationMinutes
      : null;
  const estimatedArrivalAt =
    etaMinutes !== null
      ? new Date(now.getTime() + etaMinutes * 60 * 1000)
      : null;

  const preAlert = {
    preAlertId: generatePreAlertId(),
    hospitalId: hospitalDoc._id,
    hospitalCode: hospitalDoc.code,
    hospitalName: hospitalDoc.name,
    hospitalShortName: hospitalDoc.shortName || hospitalDoc.name,
    status: "sent",
    sentAt: now,
    etaMinutes,
    estimatedArrivalAt,
    distanceKm: route?.distanceKm ?? null,
    routeProvider: route?.provider ?? null,
    isFallbackRoute: Boolean(route?.isFallback),
    trafficIsSimulated: Boolean(route?.trafficAdjustment?.isSimulated ?? true),
    trafficLevel: route?.trafficAdjustment?.level ?? null,
    matchScore,
    matchConfidence,
    patientSummary: incident.patient.toObject
      ? incident.patient.toObject()
      : incident.patient,
    requiredResources: incident.requiredResources.toObject
      ? incident.requiredResources.toObject()
      : incident.requiredResources,
    notes: typeof notes === "string" && notes.trim() ? notes.trim().slice(0, 300) : null,
  };

  incident.preAlerts.push(preAlert);
  incident.activePreAlertId = preAlert.preAlertId;
  incident.preAlertStatus = "sent";
  incident.assignedHospital = {
    hospitalId: hospitalDoc._id,
    code: hospitalDoc.code,
    name: hospitalDoc.name,
    shortName: hospitalDoc.shortName || hospitalDoc.name,
    area: hospitalDoc.area,
  };
  incident.status = isReroute ? "rerouted" : "dispatched";
  if (isReroute) {
    incident.rerouteCount += 1;
  }

  incident.history.push({
    event: isReroute ? "hospital_rerouted" : "hospital_dispatched",
    timestamp: now,
    actor,
    hospitalCode: hospitalDoc.code,
    status: incident.status,
    details: `${isReroute ? "Rerouted" : "Dispatched"} to ${hospitalDoc.shortName || hospitalDoc.name} (${hospitalDoc.code}); pre-alert ${preAlert.preAlertId} sent (ETA ${etaMinutes ?? "unknown"} min)`,
  });

  await incident.save();

  const savedPreAlert = incident.preAlerts[incident.preAlerts.length - 1];
  const alertPayload = buildPreAlertSocketPayload(
    incident,
    savedPreAlert,
    "prealert:new"
  );
  const preAlertBroadcasted = emitPreAlertEvent(
    "prealert:new",
    hospitalDoc.code,
    incident.incidentId,
    alertPayload
  );
  emitEmergencyStatus(incident.incidentId, buildStatusSummary(incident));

  return {
    preAlert: savedPreAlert,
    preAlertBroadcasted,
    route,
  };
};

const registerIncident = async (body = {}) => {
  const {
    ambulanceId,
    emergencyType,
    severity = "critical",
    location,
    patient,
    requiredResources,
    bloodGroup,
    trafficLevel,
    autoDispatch = false,
  } = body;

  if (!location) {
    throw createHttpError(400, "location coordinates are required");
  }
  const coords = normalizeCoordinates(location, "incident location");
  const profile = getEmergencyProfile(emergencyType);
  const patientInput =
    patient && typeof patient === "object" ? { ...patient } : {};
  if (bloodGroup && !patientInput.bloodGroup) {
    patientInput.bloodGroup = bloodGroup;
  }
  const sanitizedPatient = sanitizeMinimalPatient(patientInput);
  const derivedResources = deriveRequiredResources(
    profile,
    sanitizedPatient,
    requiredResources
  );

  const geoPoint = { type: "Point", coordinates: [coords.lng, coords.lat] };
  const resolvedAmbulanceId =
    typeof ambulanceId === "string" && ambulanceId.trim()
      ? ambulanceId.trim().toUpperCase()
      : `AMB-MUM-${crypto.randomInt(100, 999)}`;

  const incident = new Emergency({
    incidentId: generateIncidentId(),
    ambulanceId: resolvedAmbulanceId,
    emergencyType: profile.type,
    severity,
    status: "registered",
    originLocation: geoPoint,
    currentLocation: geoPoint,
    patient: sanitizedPatient,
    requiredResources: derivedResources,
    history: [
      {
        event: "incident_registered",
        timestamp: new Date(),
        actor: resolvedAmbulanceId,
        status: "registered",
        details: `Registered ${profile.label} (${severity}) emergency incident`,
      },
    ],
  });

  await incident.save();

  const hospitals = await Hospital.find({});
  const recommendations = await matchHospitals({
    ambulanceCoords: coords,
    emergencyType: profile.type,
    hospitals,
    bloodGroup: sanitizedPatient.bloodGroup,
    trafficLevel,
    limit: 3,
  });

  let dispatchResult = null;
  if (autoDispatch && recommendations.matches.length > 0) {
    const topMatch = recommendations.matches[0];
    const hospitalDoc = await Hospital.findOne({ code: topMatch.hospital.code });
    if (hospitalDoc) {
      dispatchResult = await assignHospitalAndSendPreAlert({
        incident,
        hospitalDoc,
        route: topMatch.route,
        matchScore: topMatch.totalScore,
        matchConfidence: topMatch.confidenceLevel,
        notes: "Auto-dispatched to top eligible match on registration",
        isReroute: false,
        actor: "system",
      });
    }
  } else {
    emitEmergencyStatus(incident.incidentId, buildStatusSummary(incident));
  }

  return {
    incident,
    recommendations,
    dispatch: dispatchResult,
  };
};

const dispatchIncident = async (incidentId, body = {}) => {
  const incident = await findEmergencyByIncidentId(incidentId);
  assertNotTerminal(incident);

  const { hospitalIdOrCode, trafficLevel, notes, actor = "dispatcher" } = body;
  const currentCoords = incident.currentLocation.coordinates;

  let hospitalDoc = null;
  let route = null;
  let matchScore = null;
  let matchConfidence = null;

  if (hospitalIdOrCode) {
    hospitalDoc = await findHospitalByIdOrCode(hospitalIdOrCode);
    if (!hospitalDoc) {
      throw createHttpError(404, `Hospital not found: ${hospitalIdOrCode}`);
    }
    if (hospitalDoc.status === "closed" || hospitalDoc.status === "diverting") {
      throw createHttpError(
        409,
        `Cannot dispatch to ${hospitalDoc.code}: status is "${hospitalDoc.status}"`
      );
    }
    route = await getRoute(currentCoords, hospitalDoc.location, {
      trafficLevel,
      isEmergency: true,
    });
  } else {
    const hospitals = await Hospital.find({
      code: { $nin: incident.excludedHospitalCodes || [] },
    });
    const match = await matchHospitals({
      ambulanceCoords: currentCoords,
      emergencyType: incident.emergencyType,
      hospitals,
      bloodGroup: incident.patient?.bloodGroup,
      trafficLevel,
      limit: 3,
    });
    if (match.matches.length === 0) {
      throw createHttpError(
        409,
        `No eligible hospitals available for ${incident.emergencyType} emergency`
      );
    }
    const top = match.matches[0];
    hospitalDoc = await Hospital.findOne({ code: top.hospital.code });
    route = top.route;
    matchScore = top.totalScore;
    matchConfidence = top.confidenceLevel;
  }

  // If replacing an existing open pre-alert, mark the previous one superseded
  const existingAlert = getActivePreAlert(incident);
  if (
    existingAlert &&
    ["sent", "acknowledged"].includes(existingAlert.status) &&
    existingAlert.hospitalCode !== hospitalDoc.code
  ) {
    existingAlert.status = "superseded";
    existingAlert.respondedAt = new Date();
    existingAlert.responseNote = `Superseded by dispatch to ${hospitalDoc.code}`;
    emitPreAlertEvent(
      "prealert:updated",
      existingAlert.hospitalCode,
      incident.incidentId,
      buildPreAlertSocketPayload(incident, existingAlert, "prealert:updated")
    );
  }

  const dispatchResult = await assignHospitalAndSendPreAlert({
    incident,
    hospitalDoc,
    route,
    matchScore,
    matchConfidence,
    notes,
    isReroute: false,
    actor,
  });

  return { incident, ...dispatchResult };
};

const acknowledgePreAlert = async (incidentId, body = {}) => {
  const incident = await findEmergencyByIncidentId(incidentId);
  assertNotTerminal(incident);

  const activeAlert = getActivePreAlert(incident);
  if (!activeAlert) {
    throw createHttpError(409, "No active pre-alert found for this incident");
  }

  if (
    body.hospitalIdOrCode &&
    String(body.hospitalIdOrCode).trim().toUpperCase() !==
      activeAlert.hospitalCode &&
    String(body.hospitalIdOrCode).trim() !== String(activeAlert.hospitalId)
  ) {
    throw createHttpError(
      403,
      `Active pre-alert belongs to ${activeAlert.hospitalCode}, not ${body.hospitalIdOrCode}`
    );
  }

  if (activeAlert.status !== "sent") {
    throw createHttpError(
      409,
      `Pre-alert ${activeAlert.preAlertId} cannot be acknowledged from status "${activeAlert.status}"`
    );
  }

  const now = new Date();
  activeAlert.status = "acknowledged";
  activeAlert.respondedAt = now;
  activeAlert.respondedByRole =
    typeof body.respondedByRole === "string" && body.respondedByRole.trim()
      ? body.respondedByRole.trim()
      : "ER_DESK";
  activeAlert.assignedBay =
    typeof body.assignedBay === "string" && body.assignedBay.trim()
      ? body.assignedBay.trim()
      : null;
  activeAlert.responseNote =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 300)
      : "Pre-alert acknowledged; ER team preparing.";

  incident.status = "acknowledged";
  incident.preAlertStatus = "acknowledged";
  incident.history.push({
    event: "prealert_acknowledged",
    timestamp: now,
    actor: `${activeAlert.hospitalCode}:${activeAlert.respondedByRole}`,
    hospitalCode: activeAlert.hospitalCode,
    status: "acknowledged",
    details: `${activeAlert.hospitalShortName || activeAlert.hospitalCode} acknowledged pre-alert ${activeAlert.preAlertId}${activeAlert.assignedBay ? ` (Bay: ${activeAlert.assignedBay})` : ""}`,
  });

  await incident.save();

  const payload = buildPreAlertSocketPayload(
    incident,
    activeAlert,
    "prealert:updated"
  );
  const broadcasted = emitPreAlertEvent(
    "prealert:updated",
    activeAlert.hospitalCode,
    incident.incidentId,
    payload
  );
  emitEmergencyStatus(incident.incidentId, buildStatusSummary(incident));

  return { incident, preAlert: activeAlert, broadcasted };
};

const rerouteIncident = async (incidentId, body = {}) => {
  const incident = await findEmergencyByIncidentId(incidentId);
  assertNotTerminal(incident);

  const {
    currentLocation,
    hospitalIdOrCode,
    reason,
    excludeHospitalCodes = [],
    trafficLevel,
    notes,
    actor = "dispatcher",
  } = body;

  if (currentLocation) {
    const updatedCoords = normalizeCoordinates(
      currentLocation,
      "currentLocation"
    );
    incident.currentLocation = {
      type: "Point",
      coordinates: [updatedCoords.lng, updatedCoords.lat],
    };
  }

  const excludedSet = new Set(
    (incident.excludedHospitalCodes || []).map((c) => c.toUpperCase())
  );
  for (const code of Array.isArray(excludeHospitalCodes)
    ? excludeHospitalCodes
    : []) {
    if (typeof code === "string" && code.trim()) {
      excludedSet.add(code.trim().toUpperCase());
    }
  }

  const previousAlert = getActivePreAlert(incident);
  if (previousAlert) {
    excludedSet.add(previousAlert.hospitalCode.toUpperCase());
    if (["sent", "acknowledged"].includes(previousAlert.status)) {
      previousAlert.status = "superseded";
      previousAlert.respondedAt = new Date();
      previousAlert.responseNote =
        reason || "Superseded due to ambulance rerouting";
      emitPreAlertEvent(
        "prealert:updated",
        previousAlert.hospitalCode,
        incident.incidentId,
        buildPreAlertSocketPayload(incident, previousAlert, "prealert:updated")
      );
    }
  }

  incident.excludedHospitalCodes = [...excludedSet];

  const originCoords = incident.currentLocation.coordinates;
  let newHospitalDoc = null;
  let route = null;
  let matchScore = null;
  let matchConfidence = null;

  if (hospitalIdOrCode) {
    newHospitalDoc = await findHospitalByIdOrCode(hospitalIdOrCode);
    if (!newHospitalDoc) {
      throw createHttpError(404, `Hospital not found: ${hospitalIdOrCode}`);
    }
    if (
      newHospitalDoc.status === "closed" ||
      newHospitalDoc.status === "diverting"
    ) {
      throw createHttpError(
        409,
        `Cannot reroute to ${newHospitalDoc.code}: status is "${newHospitalDoc.status}"`
      );
    }
    route = await getRoute(originCoords, newHospitalDoc.location, {
      trafficLevel,
      isEmergency: true,
    });
  } else {
    const candidates = await Hospital.find({
      code: { $nin: incident.excludedHospitalCodes },
    });
    const match = await matchHospitals({
      ambulanceCoords: originCoords,
      emergencyType: incident.emergencyType,
      hospitals: candidates,
      bloodGroup: incident.patient?.bloodGroup,
      trafficLevel,
      limit: 3,
    });
    if (match.matches.length === 0) {
      incident.status = "reroute_required";
      incident.preAlertStatus = previousAlert ? previousAlert.status : "none";
      incident.history.push({
        event: "reroute_failed",
        timestamp: new Date(),
        actor,
        status: "reroute_required",
        details: "No alternate eligible hospital found during reroute",
      });
      await incident.save();
      throw createHttpError(
        409,
        "No alternate eligible hospitals available for rerouting"
      );
    }
    const top = match.matches[0];
    newHospitalDoc = await Hospital.findOne({ code: top.hospital.code });
    route = top.route;
    matchScore = top.totalScore;
    matchConfidence = top.confidenceLevel;
  }

  const rerouteNote =
    notes || (reason ? `Rerouted: ${reason}` : "Rerouted to alternate eligible hospital");

  const dispatchResult = await assignHospitalAndSendPreAlert({
    incident,
    hospitalDoc: newHospitalDoc,
    route,
    matchScore,
    matchConfidence,
    notes: rerouteNote,
    isReroute: true,
    actor,
  });

  return {
    incident,
    previousHospitalCode: previousAlert?.hospitalCode || null,
    ...dispatchResult,
  };
};

const rejectPreAlert = async (incidentId, body = {}) => {
  const incident = await findEmergencyByIncidentId(incidentId);
  assertNotTerminal(incident);

  const activeAlert = getActivePreAlert(incident);
  if (!activeAlert) {
    throw createHttpError(409, "No active pre-alert found for this incident");
  }

  if (
    body.hospitalIdOrCode &&
    String(body.hospitalIdOrCode).trim().toUpperCase() !==
      activeAlert.hospitalCode &&
    String(body.hospitalIdOrCode).trim() !== String(activeAlert.hospitalId)
  ) {
    throw createHttpError(
      403,
      `Active pre-alert belongs to ${activeAlert.hospitalCode}, not ${body.hospitalIdOrCode}`
    );
  }

  if (!["sent", "acknowledged"].includes(activeAlert.status)) {
    throw createHttpError(
      409,
      `Pre-alert ${activeAlert.preAlertId} cannot be rejected from status "${activeAlert.status}"`
    );
  }

  const rejectionReason =
    typeof body.reason === "string" && body.reason.trim()
      ? body.reason.trim().slice(0, 300)
      : null;
  if (!rejectionReason) {
    throw createHttpError(400, "A rejection reason is required");
  }

  const now = new Date();
  activeAlert.status = "rejected";
  activeAlert.respondedAt = now;
  activeAlert.respondedByRole =
    typeof body.respondedByRole === "string" && body.respondedByRole.trim()
      ? body.respondedByRole.trim()
      : "ER_DESK";
  activeAlert.rejectionReason = rejectionReason;

  if (!incident.excludedHospitalCodes.includes(activeAlert.hospitalCode)) {
    incident.excludedHospitalCodes.push(activeAlert.hospitalCode);
  }

  incident.status = "reroute_required";
  incident.preAlertStatus = "rejected";
  incident.history.push({
    event: "prealert_rejected",
    timestamp: now,
    actor: `${activeAlert.hospitalCode}:${activeAlert.respondedByRole}`,
    hospitalCode: activeAlert.hospitalCode,
    status: "reroute_required",
    details: `${activeAlert.hospitalShortName || activeAlert.hospitalCode} rejected pre-alert ${activeAlert.preAlertId}: ${rejectionReason}`,
  });

  await incident.save();

  const payload = buildPreAlertSocketPayload(
    incident,
    activeAlert,
    "prealert:updated"
  );
  const broadcasted = emitPreAlertEvent(
    "prealert:updated",
    activeAlert.hospitalCode,
    incident.incidentId,
    payload
  );
  emitEmergencyStatus(incident.incidentId, buildStatusSummary(incident));

  let rerouteResult = null;
  if (body.autoReroute) {
    rerouteResult = await rerouteIncident(incident.incidentId, {
      reason: `Previous hospital ${activeAlert.hospitalCode} rejected: ${rejectionReason}`,
      trafficLevel: body.trafficLevel,
      actor: "system:auto-reroute",
    });
  }

  return {
    incident: rerouteResult ? rerouteResult.incident : incident,
    rejectedPreAlert: activeAlert,
    broadcasted,
    reroute: rerouteResult
      ? {
          preAlert: rerouteResult.preAlert,
          preAlertBroadcasted: rerouteResult.preAlertBroadcasted,
          route: rerouteResult.route,
        }
      : null,
  };
};

const updateIncidentStatus = async (incidentId, body = {}) => {
  const incident = await findEmergencyByIncidentId(incidentId);
  assertNotTerminal(incident);
  const { status, notes, actor = "dispatcher" } = body;

  if (!VALID_STATUS_TRANSITIONS.includes(status)) {
    throw createHttpError(
      400,
      `Invalid status "${status}". Allowed: ${VALID_STATUS_TRANSITIONS.join(", ")}`
    );
  }

  const now = new Date();
  incident.status = status;

  const activeAlert = getActivePreAlert(incident);
  if (activeAlert && status === "handover_complete") {
    activeAlert.status = "completed";
    incident.preAlertStatus = "completed";
    emitPreAlertEvent(
      "prealert:updated",
      activeAlert.hospitalCode,
      incident.incidentId,
      buildPreAlertSocketPayload(incident, activeAlert, "prealert:updated")
    );
  } else if (activeAlert && status === "cancelled") {
    activeAlert.status = "cancelled";
    incident.preAlertStatus = "cancelled";
    emitPreAlertEvent(
      "prealert:updated",
      activeAlert.hospitalCode,
      incident.incidentId,
      buildPreAlertSocketPayload(incident, activeAlert, "prealert:updated")
    );
  }

  incident.history.push({
    event: `incident_${status}`,
    timestamp: now,
    actor,
    hospitalCode: incident.assignedHospital?.code || null,
    status,
    details:
      typeof notes === "string" && notes.trim()
        ? notes.trim().slice(0, 300)
        : `Incident transitioned to ${status}`,
  });

  await incident.save();
  emitEmergencyStatus(incident.incidentId, buildStatusSummary(incident));

  return incident;
};

const getHospitalPreAlerts = async (hospitalIdOrCode, statusFilter = null) => {
  const hospital = await findHospitalByIdOrCode(hospitalIdOrCode);
  if (!hospital) {
    throw createHttpError(404, `Hospital not found: ${hospitalIdOrCode}`);
  }

  const incidents = await Emergency.find({
    "preAlerts.hospitalCode": hospital.code,
  }).sort({ updatedAt: -1 });

  const alerts = [];
  for (const incident of incidents) {
    for (const alert of incident.preAlerts) {
      if (alert.hospitalCode !== hospital.code) continue;
      if (statusFilter && alert.status !== statusFilter) continue;
      alerts.push({
        incidentId: incident.incidentId,
        ambulanceId: incident.ambulanceId,
        emergencyType: incident.emergencyType,
        severity: incident.severity,
        incidentStatus: incident.status,
        preAlert: alert,
      });
    }
  }

  alerts.sort(
    (a, b) => new Date(b.preAlert.sentAt) - new Date(a.preAlert.sentAt)
  );

  return { hospital: { code: hospital.code, name: hospital.name }, alerts };
};

module.exports = {
  registerIncident,
  dispatchIncident,
  acknowledgePreAlert,
  rejectPreAlert,
  rerouteIncident,
  updateIncidentStatus,
  findEmergencyByIncidentId,
  getHospitalPreAlerts,
};
