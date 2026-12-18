const {
  startDemo,
  resetDemo,
  getDemoStatus,
} = require("../simulator/demoScenario");

const fetchDemoStatus = (req, res) => {
  res.status(200).json({
    success: true,
    data: getDemoStatus(),
  });
};

const triggerStartDemo = async (req, res) => {
  const { stepDelayMs, moveDelayMs } = req.body || {};
  const state = await startDemo({
    stepDelayMs: Number.isFinite(stepDelayMs) ? Math.max(200, Math.min(5000, stepDelayMs)) : 1500,
    moveDelayMs: Number.isFinite(moveDelayMs) ? Math.max(150, Math.min(3000, moveDelayMs)) : 800,
  });
  res.status(202).json({
    success: true,
    message: "SIMULATED Ghatkopar cardiac demo started.",
    data: state,
  });
};

const triggerResetDemo = async (req, res) => {
  const result = await resetDemo();
  res.status(200).json({
    success: true,
    message: `Demo reset cleanly (${result.removedIncidents} simulated incident(s) removed).`,
    data: result.state,
  });
};

module.exports = {
  fetchDemoStatus,
  triggerStartDemo,
  triggerResetDemo,
};
