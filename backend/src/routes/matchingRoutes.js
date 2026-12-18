const express = require("express");
const {
  getMatchingProfiles,
  recommendHospitals,
} = require("../controllers/matchingController");

const router = express.Router();

router.get("/profiles", getMatchingProfiles);
router.post("/recommend", recommendHospitals);

module.exports = router;
