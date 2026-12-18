const express = require("express");
const {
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
} = require("../controllers/emergencyController");

const router = express.Router();

router.get("/hospital/:hospitalIdOrCode/prealerts", listHospitalPreAlerts);
router.post("/", createEmergency);
router.get("/", listEmergencies);
router.get("/:incidentId", getEmergency);
router.get("/:incidentId/history", getEmergencyHistory);
router.post("/:incidentId/dispatch", dispatchEmergency);
router.post("/:incidentId/acknowledge", acknowledgeEmergencyPreAlert);
router.post("/:incidentId/reject", rejectEmergencyPreAlert);
router.post("/:incidentId/reroute", rerouteEmergency);
router.patch("/:incidentId/status", patchEmergencyStatus);

module.exports = router;
