const { Server } = require("socket.io");

let io = null;

const initSocket = (httpServer, allowedOrigins = ["http://localhost:5173"]) => {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Socket.IO CORS blocked origin: ${origin}`));
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH"],
    },
  });

  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on("join:hospital", (hospitalCode) => {
      if (typeof hospitalCode === "string" && hospitalCode.trim()) {
        const room = `hospital:${hospitalCode.trim().toUpperCase()}`;
        socket.join(room);
      }
    });

    socket.on("leave:hospital", (hospitalCode) => {
      if (typeof hospitalCode === "string" && hospitalCode.trim()) {
        const room = `hospital:${hospitalCode.trim().toUpperCase()}`;
        socket.leave(room);
      }
    });

    socket.on("join:emergency", (incidentId) => {
      if (typeof incidentId === "string" && incidentId.trim()) {
        const room = `emergency:${incidentId.trim().toUpperCase()}`;
        socket.join(room);
      }
    });

    socket.on("leave:emergency", (incidentId) => {
      if (typeof incidentId === "string" && incidentId.trim()) {
        const room = `emergency:${incidentId.trim().toUpperCase()}`;
        socket.leave(room);
      }
    });

    socket.on("disconnect", (reason) => {
      console.log(`Socket disconnected: ${socket.id} (${reason})`);
    });
  });

  return io;
};

const getIO = () => io;

const emitCapacityUpdate = (payload) => {
  if (!io) {
    return false;
  }
  io.emit("capacity:update", payload);
  return true;
};

const emitPreAlertEvent = (eventName, hospitalCode, incidentId, payload) => {
  if (!io) {
    return false;
  }
  const rooms = [];
  if (typeof hospitalCode === "string" && hospitalCode.trim()) {
    rooms.push(`hospital:${hospitalCode.trim().toUpperCase()}`);
  }
  if (typeof incidentId === "string" && incidentId.trim()) {
    rooms.push(`emergency:${incidentId.trim().toUpperCase()}`);
  }
  if (rooms.length === 0) {
    return false;
  }
  let target = io;
  for (const room of rooms) {
    target = target.to(room);
  }
  target.emit(eventName, payload);
  return true;
};

const emitEmergencyStatus = (incidentId, summaryPayload) => {
  if (!io) {
    return false;
  }
  if (typeof incidentId === "string" && incidentId.trim()) {
    io.to(`emergency:${incidentId.trim().toUpperCase()}`).emit(
      "emergency:update",
      summaryPayload
    );
  }
  io.emit("emergency:status", summaryPayload);
  return true;
};

const emitAmbulanceLocation = (incidentId, locationPayload) => {
  if (!io) {
    return false;
  }
  if (typeof incidentId === "string" && incidentId.trim()) {
    io.to(`emergency:${incidentId.trim().toUpperCase()}`).emit(
      "ambulance:location",
      locationPayload
    );
  }
  io.emit("ambulance:location", locationPayload);
  return true;
};

const emitDemoUpdate = (demoPayload) => {
  if (!io) {
    return false;
  }
  io.emit("demo:update", demoPayload);
  return true;
};

const closeSocket = async () => {
  if (!io) {
    return;
  }
  const instance = io;
  io = null;
  await new Promise((resolve) => instance.close(resolve));
};

module.exports = {
  initSocket,
  getIO,
  emitCapacityUpdate,
  emitPreAlertEvent,
  emitEmergencyStatus,
  emitAmbulanceLocation,
  emitDemoUpdate,
  closeSocket,
};
