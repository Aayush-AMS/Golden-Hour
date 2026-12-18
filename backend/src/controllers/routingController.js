const mongoose = require("mongoose");
const Hospital = require("../models/Hospital");
const { getRoute } = require("../services/routingService");

const findHospitalByIdOrCode = async (idOrCode) => {
  const trimmed = String(idOrCode || "").trim();
  if (!trimmed) return null;
  if (mongoose.isValidObjectId(trimmed)) {
    const byId = await Hospital.findById(trimmed);
    if (byId) return byId;
  }
  return Hospital.findOne({ code: trimmed.toUpperCase() });
};

const calculateRoute = async (req, res) => {
  const { ambulance, hospital, hospitalIdOrCode, trafficLevel, isEmergency } =
    req.body || {};

  if (!ambulance) {
    const err = new Error("ambulance coordinates are required");
    err.statusCode = 400;
    throw err;
  }

  let destinationCoords = hospital;
  let hospitalMeta = null;

  if (!destinationCoords && hospitalIdOrCode) {
    const hospitalDoc = await findHospitalByIdOrCode(hospitalIdOrCode);
    if (!hospitalDoc) {
      const err = new Error(`Hospital not found: ${hospitalIdOrCode}`);
      err.statusCode = 404;
      throw err;
    }
    destinationCoords = hospitalDoc.location;
    hospitalMeta = {
      id: hospitalDoc._id,
      code: hospitalDoc.code,
      name: hospitalDoc.name,
      shortName: hospitalDoc.shortName,
      area: hospitalDoc.area,
    };
  }

  if (!destinationCoords) {
    const err = new Error(
      "Provide either hospital coordinates or hospitalIdOrCode"
    );
    err.statusCode = 400;
    throw err;
  }

  const route = await getRoute(ambulance, destinationCoords, {
    trafficLevel,
    isEmergency: isEmergency === undefined ? true : Boolean(isEmergency),
  });

  res.status(200).json({
    success: true,
    hospital: hospitalMeta,
    data: route,
  });
};

module.exports = { calculateRoute };
