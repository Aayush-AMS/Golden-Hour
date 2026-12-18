# Golden Hour — Ambulance Routing & Hospital Pre-Alert (Mumbai)

**Singularity 2.0 · Problem Statement PS-01**

Golden Hour is a MERN-stack emergency coordination prototype designed for Mumbai. It matches incoming ambulance emergencies to eligible hospitals based on clinical capabilities, resource availability, specialists, travel time, and data freshness — then dispatches real-time hospital pre-alerts with acknowledgement, rejection, and rerouting workflows.

> **Status:** Backend Phases 0–5 are implemented and tested. Frontend (`Frontend/`) is currently at the Phase 0 React + Vite scaffold stage.

---

## Technology Stack (MERN + Real-Time)

| Layer | Technologies |
|---|---|
| **Database** | MongoDB with Mongoose (`2dsphere` geospatial indexes) |
| **Backend** | Node.js (v24), Express 5, `dotenv`, `cors`, `node-cron` |
| **Real-Time** | Socket.IO (`socket.io`) with hospital and emergency rooms |
| **Routing** | OSRM (`router.project-osrm.org`) with Haversine fallback |
| **Frontend** | React 19, Vite 8, ESLint *(Phase 0 scaffold)* |
| **Testing** | Node.js built-in test runner (`node:test`) |

---

## Project Structure

```text
Ambulance/
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── config/
│       │   ├── db.js                     # Mongoose connection & status helper
│       │   └── clinicalRequirements.js   # Configurable emergency profiles & weights
│       ├── controllers/                  # Express request handlers
│       ├── middleware/
│       │   └── errorHandler.js           # 404 & centralized error handler
│       ├── models/
│       │   ├── Hospital.js               # GeoJSON hospital model + simulated flags
│       │   └── Emergency.js              # Incident, minimal patient data, pre-alerts & history
│       ├── routes/                       # health, hospitals, routing, matching, emergencies
│       ├── services/
│       │   ├── hospitalReadiness.js      # Freshness/stale-data indicators & Socket payloads
│       │   ├── routingService.js         # OSRM integration + simulated traffic + fallback
│       │   ├── hospitalMatchingService.js# Explainable top-3 matching engine
│       │   └── emergencyService.js       # Register, dispatch, ack, reject, reroute workflow
│       ├── simulator/
│       │   └── readinessSimulator.js     # node-cron simulated capacity updater
│       ├── sockets/
│       │   └── socketServer.js           # Socket.IO setup & room-scoped emitters
│       ├── tests/
│       │   └── hospitalMatching.test.js  # Unit tests across 6 emergency types
│       ├── seed.js                       # Idempotent 25 Mumbai hospitals seed script
│       └── server.js                     # Express + HTTP + Socket.IO entrypoint
├── Frontend/                             # React + Vite scaffold
│   ├── .env.example
│   ├── vite.config.js                    # Port 5173 + /api proxy to backend
│   └── src/
├── .gitignore
└── README.md
```

---

## Backend Setup Instructions

### Prerequisites
- Node.js `v18+` (developed on `v24.13.1`)
- MongoDB running locally (or a MongoDB Atlas connection string)

### 1. Install Dependencies
```bash
cd backend
npm install
```
*(On Windows PowerShell, if `npm.ps1` is blocked by execution policy, use `npm.cmd`.)*

### 2. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and update values as needed:
```bash
cp .env.example .env
```

### 3. Seed Mumbai Hospitals (25 Hospitals, Idempotent)
```bash
node src/seed.js
```
Running this script multiple times updates existing hospital records by `code` and creates **no duplicates**.

### 4. Start the Backend Server
```bash
# Development (auto-reload with nodemon)
npm run dev

# Production
npm start
```
Server runs on `http://localhost:5000`.

### 5. Run Backend Unit Tests
```bash
node --test src/tests/hospitalMatching.test.js
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default / Example | Description |
|---|---|---|
| `PORT` | `5000` | HTTP & Socket.IO server port |
| `NODE_ENV` | `development` | Hides error stack traces when set to `production` |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated allowed CORS origins |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/golden-hour` | MongoDB connection string |
| `ENABLE_SIMULATOR` | `true` | Enables/disables the `node-cron` readiness simulator |
| `SIMULATOR_CRON` | `*/30 * * * * *` | 6-field cron expression for simulated capacity updates |
| `STALE_THRESHOLD_MINUTES` | `5` | Threshold after which hospital data is flagged stale |
| `OSRM_BASE_URL` | `https://router.project-osrm.org` | OSRM routing server URL |
| `OSRM_TIMEOUT_MS` | `5000` | Timeout before falling back to Haversine estimation |

### Frontend (`Frontend/.env`)

| Variable | Default / Example | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5000` | Backend API base URL |

---

## API Endpoints

### Health
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Basic backend liveness message |
| `GET` | `/api/health` | Service status, uptime, and MongoDB connection state |

### Hospitals & Readiness
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/hospitals` | List hospitals with freshness/stale indicators (`?zone=&status=&stale=true\|false`) |
| `GET` | `/api/hospitals/:idOrCode` | Fetch a single hospital by Mongo `_id` or code (e.g. `MUM-KEM-012`) |
| `PATCH` | `/api/hospitals/:idOrCode/capacity` | Manually update beds, ventilators, specialists, blood units, or status and broadcast `capacity:update` |

### Routing
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/routing/route` | Compute route geometry, distance, and ETA (with clearly labelled simulated traffic adjustment) between ambulance and hospital coordinates or `hospitalIdOrCode` |

### Hospital Matching Engine
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/matching/profiles` | View configurable clinical requirements & scoring weights |
| `POST` | `/api/matching/recommend` | Return top 3 eligible hospitals with explainable scores, reasons, warnings, and excluded hospitals (`cardiac`, `stroke`, `trauma`, `burn`, `pediatric`, `respiratory`) |

### Emergencies & Pre-Alerts
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/emergencies` | Register incident with minimal patient info, derive required resources, and match top 3 hospitals (optional `autoDispatch`) |
| `GET` | `/api/emergencies` | List incidents (`?status=&emergencyType=&ambulanceId=`) |
| `GET` | `/api/emergencies/:incidentId` | Fetch incident details |
| `GET` | `/api/emergencies/:incidentId/history` | Fetch chronological audit timeline & full pre-alert history |
| `POST` | `/api/emergencies/:incidentId/dispatch` | Dispatch to chosen or top-matched hospital and emit `prealert:new` |
| `POST` | `/api/emergencies/:incidentId/acknowledge` | Hospital acknowledges active pre-alert (optional `assignedBay`) |
| `POST` | `/api/emergencies/:incidentId/reject` | Hospital rejects with required `reason`; supports `autoReroute: true` |
| `POST` | `/api/emergencies/:incidentId/reroute` | Reroute to alternate eligible hospital, mark previous alert `superseded` |
| `PATCH` | `/api/emergencies/:incidentId/status` | Transition to `arrived`, `handover_complete`, or `cancelled` |
| `GET` | `/api/emergencies/hospital/:hospitalIdOrCode/prealerts` | List a hospital's incoming/historical pre-alerts (`?status=`) |

### Socket.IO Events

| Direction | Event / Room | Purpose |
|---|---|---|
| Client → Server | `join:hospital` (`code`) | Subscribe to pre-alerts for a specific hospital room (`hospital:<CODE>`) |
| Client → Server | `join:emergency` (`incidentId`) | Subscribe to updates for a specific incident (`emergency:<INCIDENT_ID>`) |
| Server → All | `capacity:update` | Broadcast simulated or manual hospital capacity updates |
| Server → Rooms | `prealert:new` | New pre-alert dispatched to a hospital & incident room |
| Server → Rooms | `prealert:updated` | Pre-alert acknowledged, rejected, superseded, completed, or cancelled |
| Server → All / Room | `emergency:status` / `emergency:update` | Non-patient incident status summary for dispatch monitoring |

---

## Real vs. Simulated Data

Golden Hour strictly separates real reference data from simulated prototype values so no mock data is misrepresented as live hospital or traffic feeds.

| Data Type | Classification | Details |
|---|---|---|
| Hospital names & GeoJSON coordinates (25 Mumbai hospitals) | **Real (reference)** | Verified public locations in South, Central, Western, and Eastern Mumbai |
| Road geometry & base travel distance/duration | **Real (OSRM)** | Retrieved from OSRM `route/v1/driving` when available (falls back to Haversine × `1.35` if OSRM is unreachable) |
| ICU beds, emergency beds, ventilators | **SIMULATED** | Seeded and periodically adjusted by `node-cron`; tagged with `isSimulatedData: true` and `dataSource` |
| Specialist counts, blood bank availability, ER acceptance status | **SIMULATED** | Placeholder prototype data only — **not** live hospital capacity |
| Traffic congestion adjustments | **SIMULATED** | **OSRM does NOT provide live traffic.** Congestion multipliers use a time-of-day IST profile (labelled `isSimulated: true`, `liveTrafficAvailable: false`) |
| Patient information | **Synthetic / Minimal** | Privacy-by-design schema accepts only minimal clinical triage fields (no names, phone numbers, addresses, or IDs) |

---

## Notes
- `backend/package.json` still contains an unused `razorpay` dependency and `"main": "index.js"` from initial scaffolding (kept untouched for now; `start`/`dev` scripts correctly run `src/server.js`).
- Never commit `.env` files — always use `.env.example` as the template.
