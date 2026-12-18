const mongoose = require("mongoose");
const {
  EMERGENCY_PROFILES,
  VALID_BLOOD_GROUPS,
} = require("../config/clinicalRequirements");

const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["Point"],
      required: true,
      default: "Point",
    },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (coords) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message: "Coordinates must be a valid GeoJSON [longitude, latitude] pair",
      },
    },
  },
  { _id: false }
);

// Minimal clinical patient data only (privacy-by-design: no name, phone, address, or ID)
const minimalPatientSchema = new mongoose.Schema(
  {
    ageGroup: {
      type: String,
      enum: ["neonate", "pediatric", "adult", "elderly", "unknown"],
      default: "unknown",
    },
    sex: {
      type: String,
      enum: ["female", "male", "other", "unknown"],
      default: "unknown",
    },
    bloodGroup: {
      type: String,
      enum: [...VALID_BLOOD_GROUPS, null],
      default: null,
    },
    chiefComplaint: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },
    vitals: {
      heartRate: { type: Number, min: 0, max: 350, default: null },
      spo2: { type: Number, min: 0, max: 100, default: null },
      bloodPressure: { type: String, trim: true, maxlength: 20, default: null },
      gcsScore: { type: Number, min: 3, max: 15, default: null },
      conscious: { type: Boolean, default: null },
    },
  },
  { _id: false }
);

const requiredResourcesSchema = new mongoose.Schema(
  {
    capabilities: { type: [String], default: [] },
    resources: { type: [String], default: [] },
    specialists: { type: [String], default: [] },
    bloodGroup: { type: String, default: null },
  },
  { _id: false }
);

const preAlertSchema = new mongoose.Schema(
  {
    preAlertId: { type: String, required: true },
    hospitalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Hospital",
      required: true,
    },
    hospitalCode: { type: String, required: true, uppercase: true, trim: true },
    hospitalName: { type: String, required: true },
    hospitalShortName: { type: String },
    status: {
      type: String,
      enum: [
        "sent",
        "acknowledged",
        "rejected",
        "superseded",
        "completed",
        "cancelled",
      ],
      default: "sent",
    },
    sentAt: { type: Date, default: Date.now },
    respondedAt: { type: Date, default: null },
    respondedByRole: { type: String, trim: true, default: null },
    assignedBay: { type: String, trim: true, default: null },
    responseNote: { type: String, trim: true, maxlength: 300, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: null },
    notes: { type: String, trim: true, maxlength: 300, default: null },
    etaMinutes: { type: Number, min: 0, default: null },
    estimatedArrivalAt: { type: Date, default: null },
    distanceKm: { type: Number, min: 0, default: null },
    routeProvider: { type: String, default: null },
    isFallbackRoute: { type: Boolean, default: false },
    trafficIsSimulated: { type: Boolean, default: true },
    trafficLevel: { type: String, default: null },
    matchScore: { type: Number, default: null },
    matchConfidence: { type: String, default: null },
    patientSummary: { type: minimalPatientSchema, required: true },
    requiredResources: { type: requiredResourcesSchema, required: true },
  },
  { _id: false }
);

const historyEventSchema = new mongoose.Schema(
  {
    event: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    actor: { type: String, default: "system" },
    hospitalCode: { type: String, default: null },
    status: { type: String, default: null },
    details: { type: String, default: "" },
  },
  { _id: false }
);

const emergencySchema = new mongoose.Schema(
  {
    incidentId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    ambulanceId: {
      type: String,
      required: true,
      trim: true,
    },
    emergencyType: {
      type: String,
      enum: Object.keys(EMERGENCY_PROFILES),
      required: true,
    },
    severity: {
      type: String,
      enum: ["critical", "high", "moderate"],
      default: "critical",
    },
    status: {
      type: String,
      enum: [
        "registered",
        "dispatched",
        "acknowledged",
        "reroute_required",
        "rerouted",
        "arrived",
        "handover_complete",
        "cancelled",
      ],
      default: "registered",
    },
    originLocation: {
      type: geoPointSchema,
      required: true,
    },
    currentLocation: {
      type: geoPointSchema,
      required: true,
    },
    patient: {
      type: minimalPatientSchema,
      default: () => ({}),
    },
    requiredResources: {
      type: requiredResourcesSchema,
      default: () => ({}),
    },
    assignedHospital: {
      hospitalId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Hospital",
        default: null,
      },
      code: { type: String, default: null },
      name: { type: String, default: null },
      shortName: { type: String, default: null },
      area: { type: String, default: null },
    },
    activePreAlertId: {
      type: String,
      default: null,
    },
    preAlertStatus: {
      type: String,
      enum: [
        "none",
        "sent",
        "acknowledged",
        "rejected",
        "superseded",
        "completed",
        "cancelled",
      ],
      default: "none",
    },
    preAlerts: {
      type: [preAlertSchema],
      default: [],
    },
    excludedHospitalCodes: {
      type: [String],
      default: [],
    },
    rerouteCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    history: {
      type: [historyEventSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

emergencySchema.index({ originLocation: "2dsphere" });
emergencySchema.index({ status: 1, createdAt: -1 });
emergencySchema.index({ "preAlerts.hospitalCode": 1, "preAlerts.status": 1 });

const Emergency = mongoose.model("Emergency", emergencySchema);

module.exports = Emergency;
