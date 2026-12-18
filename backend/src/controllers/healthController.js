const { getDbStatus } = require("../config/db");

const getHealth = (req, res) => {
  const database = getDbStatus();
  const isHealthy = database.state === "connected";

  res.status(200).json({
    success: true,
    service: "Golden Hour API",
    status: isHealthy ? "ok" : "degraded",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database,
  });
};

module.exports = { getHealth };
