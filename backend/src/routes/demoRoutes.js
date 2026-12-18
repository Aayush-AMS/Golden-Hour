const express = require("express");
const {
  fetchDemoStatus,
  triggerStartDemo,
  triggerResetDemo,
} = require("../controllers/demoController");

const router = express.Router();

router.get("/status", fetchDemoStatus);
router.post("/start", triggerStartDemo);
router.post("/reset", triggerResetDemo);

module.exports = router;
