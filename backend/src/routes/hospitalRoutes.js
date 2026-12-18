const express = require("express");
const {
  getHospitals,
  getHospitalByIdOrCode,
  updateHospitalCapacity,
} = require("../controllers/hospitalController");

const router = express.Router();

router.get("/", getHospitals);
router.get("/:idOrCode", getHospitalByIdOrCode);
router.patch("/:idOrCode/capacity", updateHospitalCapacity);

module.exports = router;
