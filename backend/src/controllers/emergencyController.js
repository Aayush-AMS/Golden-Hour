const Emergency = require("../models/Emergency");
const {
  registerIncident,
  dispatchIncident,
  acknowledgePreAlert,
  rejectPreAlert,
  rerouteIncident,
  updateIncidentStatus,
  findEmergencyByIncidentId,
  getHospitalPreAlerts,
} = require("../services/emergencyService");

const createEmergency = async (req, res) => {
  const result = await registerIncident(req.body);
  res.status(201).json({
    success: true,
    data: result,
  });
};

const listEmergencies = async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.emergencyType) filter.emergencyType = req.query.emergencyType;
  if (req.query.ambulanceId) {
    filter.ambulanceId = String(req.query.ambulanceId).trim().toUpperCase();
  }

  const emergencies = await Emergency.find(filter).sort({ createdAt: -1 });
  res.status(200).json({
    success: true,
    count: emergencies.length,
    data: emergencies,
  });
};

const getEmergency = async (req, res) => {
  const incident = await findEmergencyByIncidentId(req.params.incidentId);
  res.status(200).json({
    success: true,
    data: incident,
  });
};

const getEmergencyHistory = async (req, res) => {
  const incident = await findEmergencyByIncidentId(req.params.incidentId);
  res.status(200).json({
    success: true,
    incidentId: incident.incidentId,
    status: incident.status,
    preAlertStatus: incident.preAlertStatus,
    rerouteCount: incident.rerouteCount,
    history: incident.history,
    preAlerts: incident.preAlerts,
  });
};

const dispatchEmergency = async (req, res) => {
  const result = await dispatchIncident(req.params.incidentId, req.body);
  res.status(200).json({
    success: true,
    data: result,
  });
};

const acknowledgeEmergencyPreAlert = async (req, res) => {
  const result = await acknowledgePreAlert(req.params.incidentId, req.body);
  res.status(200).json({
    success: true,
    data: result,
  });
};

const rejectEmergencyPreAlert = async (req, res) => {
  const result = await rejectPreAlert(req.params.incidentId, req.body);
  res.status(200).json({
    success: true,
    data: result,
  });
};

const rerouteEmergency = async (req, res) => {
  const result = await rerouteIncident(req.params.incidentId, req.body);
  res.status(200).json({
    success: true,
    data: result,
  });
};

const patchEmergencyStatus = async (req, res) => {
  const incident = await updateIncidentStatus(req.params.incidentId, req.body);
  res.status(200).json({
    success: true,
    data: incident,
  });
};

const listHospitalPreAlerts = async (req, res) => {
  const result = await getHospitalPreAlerts(
    req.params.hospitalIdOrCode,
    req.query.status || null
  );
  res.status(200).json({
    success: true,
    hospital: result.hospital,
    count: result.alerts.length,
    data: result.alerts,
  });
};

module.exports = {
  createEmergency,
  listEmergencies,
  getEmergency,
  getEmergencyHistory,
  dispatchEmergency,
  acknowledgeEmergencyPreAlert,
  rejectEmergencyPreAlert,
  rerouteEmergency,
  patchEmergencyStatus,
  listHospitalPreAlerts,
};
