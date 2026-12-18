const mongoose = require("mongoose");

const bedCountSchema = new mongoose.Schema(
  {
    total: { type: Number, required: true, min: 0 },
    available: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: function (value) {
          return this.total === undefined || value <= this.total;
        },
        message: "Available count cannot exceed total count",
      },
    },
  },
  { _id: false }
);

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
        message:
          "Coordinates must be a valid GeoJSON [longitude, latitude] pair",
      },
    },
  },
  { _id: false }
);

const hospitalSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    shortName: {
      type: String,
      trim: true,
    },
    type: {
      type: String,
      enum: ["public", "private", "trust"],
      required: true,
    },
    zone: {
      type: String,
      enum: [
        "South Mumbai",
        "Central Mumbai",
        "Western Suburbs",
        "Eastern Suburbs",
      ],
      required: true,
    },
    area: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      default: "Mumbai",
      trim: true,
    },
    location: {
      type: geoPointSchema,
      required: true,
    },
    // Clearly flags all capacity/availability fields as simulated prototype data
    isSimulatedData: {
      type: Boolean,
      required: true,
      default: true,
    },
    dataSource: {
      type: String,
      default: "SIMULATED_PROTOTYPE_DATA",
      trim: true,
    },
    capacityNote: {
      type: String,
      default:
        "SIMULATED — for Singularity 2.0 prototype demonstration only; NOT real-time hospital data.",
      trim: true,
    },
    status: {
      type: String,
      enum: ["accepting", "busy", "diverting", "closed"],
      default: "accepting",
    },
    capacity: {
      icuBeds: { type: bedCountSchema, required: true },
      emergencyBeds: { type: bedCountSchema, required: true },
      ventilators: { type: bedCountSchema, required: true },
    },
    specialists: {
      emergencyMedicine: { type: Number, default: 0, min: 0 },
      traumaSurgery: { type: Number, default: 0, min: 0 },
      cardiology: { type: Number, default: 0, min: 0 },
      neurology: { type: Number, default: 0, min: 0 },
      orthopedics: { type: Number, default: 0, min: 0 },
      pediatrics: { type: Number, default: 0, min: 0 },
      burnCare: { type: Number, default: 0, min: 0 },
      anesthesiology: { type: Number, default: 0, min: 0 },
      criticalCare: { type: Number, default: 0, min: 0 },
    },
    bloodAvailability: {
      A_POS: { type: Number, default: 0, min: 0 },
      A_NEG: { type: Number, default: 0, min: 0 },
      B_POS: { type: Number, default: 0, min: 0 },
      B_NEG: { type: Number, default: 0, min: 0 },
      AB_POS: { type: Number, default: 0, min: 0 },
      AB_NEG: { type: Number, default: 0, min: 0 },
      O_POS: { type: Number, default: 0, min: 0 },
      O_NEG: { type: Number, default: 0, min: 0 },
    },
    capabilities: {
      traumaLevel: {
        type: String,
        enum: ["Level 1", "Level 2", "Level 3", "Basic"],
        default: "Level 2",
      },
      emergencyRoom24x7: { type: Boolean, default: true },
      cathLab: { type: Boolean, default: false },
      strokeUnit: { type: Boolean, default: false },
      burnUnit: { type: Boolean, default: false },
      nicu: { type: Boolean, default: false },
      ctScan24x7: { type: Boolean, default: true },
      mri24x7: { type: Boolean, default: false },
      bloodBank24x7: { type: Boolean, default: false },
      dialysis: { type: Boolean, default: false },
      ambulanceBay: { type: Boolean, default: true },
      helipad: { type: Boolean, default: false },
    },
    lastSimulatedUpdate: {
      type: Date,
      default: Date.now,
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
    },
    lastUpdateSource: {
      type: String,
      enum: ["seed", "simulator", "manual"],
      default: "seed",
    },
  },
  {
    timestamps: true,
  }
);

// Geospatial index for nearest-hospital and $geoNear queries
hospitalSchema.index({ location: "2dsphere" });
hospitalSchema.index({ zone: 1, status: 1 });

const Hospital = mongoose.model("Hospital", hospitalSchema);

module.exports = Hospital;
