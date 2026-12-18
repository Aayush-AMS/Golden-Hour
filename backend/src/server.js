
const http = require("http");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config();

const { connectDB, disconnectDB } = require("./config/db");
const healthRoutes = require("./routes/healthRoutes");
const hospitalRoutes = require("./routes/hospitalRoutes");
const routingRoutes = require("./routes/routingRoutes");
const matchingRoutes = require("./routes/matchingRoutes");
const emergencyRoutes = require("./routes/emergencyRoutes");
const demoRoutes = require("./routes/demoRoutes");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const { initSocket, closeSocket } = require("./sockets/socketServer");
const {
  startReadinessSimulator,
  stopReadinessSimulator,
} = require("./simulator/readinessSimulator");

const app = express();
const httpServer = http.createServer(app);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error(`CORS blocked for origin: ${origin}`);
      err.statusCode = 403;
      return callback(err);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Golden Hour backend is running!",
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/hospitals", hospitalRoutes);
app.use("/api/routing", routingRoutes);
app.use("/api/matching", matchingRoutes);
app.use("/api/emergencies", emergencyRoutes);
app.use("/api/demo", demoRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5000;

let isListening = false;

const shutdown = async (signal, exitCode = 0) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  try {
    stopReadinessSimulator();
    await closeSocket();
    if (isListening) {
      await new Promise((resolve) => httpServer.close(resolve));
      isListening = false;
      console.log("HTTP server closed.");
    }
    await disconnectDB();
    process.exit(exitCode);
  } catch (err) {
    console.error("Error during shutdown:", err.message);
    process.exit(1);
  }
};

const startServer = async () => {
  try {
    await connectDB();
    initSocket(httpServer, allowedOrigins);
    await new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(PORT, () => {
        httpServer.removeListener("error", reject);
        isListening = true;
        console.log(`Golden Hour server running on port ${PORT}`);
        resolve();
      });
    });
    startReadinessSimulator();
  } catch (err) {
    console.error(`Server failed to start: ${err.message}`);
    process.exit(1);
  }
};

process.on("SIGINT", () => shutdown("SIGINT", 0));
process.on("SIGTERM", () => shutdown("SIGTERM", 0));
process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
  shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  shutdown("uncaughtException", 1);
});

if (require.main === module) {
  startServer();
}

module.exports = { app, httpServer, startServer };
