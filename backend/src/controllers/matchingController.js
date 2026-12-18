const Hospital = require("../models/Hospital");
const {
  EMERGENCY_PROFILES,
  DEFAULT_SCORING_WEIGHTS,
} = require("../config/clinicalRequirements");
const { matchHospitals } = require("../services/hospitalMatchingService");

const getMatchingProfiles = (req, res) => {
  res.status(200).json({
    success: true,
    weights: DEFAULT_SCORING_WEIGHTS,
    profiles: EMERGENCY_PROFILES,
  });
};

const recommendHospitals = async (req, res) => {
  const {
    ambulance,
    emergencyType,
    bloodGroup,
    requireBloodStock,
    excludeStale,
    trafficLevel,
    isEmergency,
    weights,
  } = req.body || {};

  if (!ambulance) {
    const err = new Error("ambulance coordinates are required");
    err.statusCode = 400;
    throw err;
  }

  if (!emergencyType) {
    const err = new Error(
      `emergencyType is required. Supported: ${Object.keys(
        EMERGENCY_PROFILES
      ).join(", ")}`
    );
    err.statusCode = 400;
    throw err;
  }

  const hospitals = await Hospital.find({});

  const result = await matchHospitals({
    ambulanceCoords: ambulance,
    emergencyType,
    hospitals,
    bloodGroup,
    requireBloodStock: Boolean(requireBloodStock),
    excludeStale: Boolean(excludeStale),
    trafficLevel,
    isEmergency: isEmergency === undefined ? true : Boolean(isEmergency),
    limit: 3,
    weights,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
};

module.exports = {
  getMatchingProfiles,
  recommendHospitals,
};
