const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const { connectDB, disconnectDB } = require("./config/db");
const Hospital = require("./models/Hospital");

const SIMULATED_NOTE =
  "SIMULATED — for Singularity 2.0 prototype demonstration only; NOT real-time hospital capacity, specialist, or blood bank data.";

/**
 * 25 Mumbai hospitals.
 * - Names and GeoJSON coordinates ([longitude, latitude]) correspond to real Mumbai hospitals.
 * - ALL capacity, specialist counts, blood units, and operational status values below are
 *   SIMULATED for prototype demonstration and must NEVER be treated as real medical availability.
 */
const mumbaiHospitals = [
  // --- South Mumbai (6) ---
  {
    code: "MUM-STG-001",
    name: "St. George's Hospital",
    shortName: "St. George's",
    type: "public",
    zone: "South Mumbai",
    area: "Fort",
    location: { type: "Point", coordinates: [72.8378, 18.9407] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 28, available: 5 },
      emergencyBeds: { total: 40, available: 11 },
      ventilators: { total: 18, available: 4 },
    },
    specialists: {
      emergencyMedicine: 4, traumaSurgery: 3, cardiology: 2, neurology: 1,
      orthopedics: 3, pediatrics: 2, burnCare: 1, anesthesiology: 4, criticalCare: 3,
    },
    bloodAvailability: {
      A_POS: 14, A_NEG: 3, B_POS: 18, B_NEG: 4, AB_POS: 7, AB_NEG: 2, O_POS: 22, O_NEG: 5,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: false, strokeUnit: false,
      burnUnit: false, nicu: false, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-GTH-002",
    name: "Gokuldas Tejpal (G.T.) Hospital",
    shortName: "G.T. Hospital",
    type: "public",
    zone: "South Mumbai",
    area: "Fort",
    location: { type: "Point", coordinates: [72.8314, 18.9446] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 32, available: 6 },
      emergencyBeds: { total: 45, available: 14 },
      ventilators: { total: 20, available: 5 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 3, cardiology: 2, neurology: 1,
      orthopedics: 3, pediatrics: 2, burnCare: 1, anesthesiology: 4, criticalCare: 3,
    },
    bloodAvailability: {
      A_POS: 16, A_NEG: 4, B_POS: 20, B_NEG: 3, AB_POS: 8, AB_NEG: 2, O_POS: 24, O_NEG: 6,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: false, strokeUnit: false,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-BMH-003",
    name: "Bombay Hospital & Medical Research Centre",
    shortName: "Bombay Hospital",
    type: "trust",
    zone: "South Mumbai",
    area: "Marine Lines",
    location: { type: "Point", coordinates: [72.828, 18.941] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 90, available: 14 },
      emergencyBeds: { total: 38, available: 9 },
      ventilators: { total: 48, available: 10 },
    },
    specialists: {
      emergencyMedicine: 6, traumaSurgery: 4, cardiology: 6, neurology: 5,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 7, criticalCare: 6,
    },
    bloodAvailability: {
      A_POS: 28, A_NEG: 6, B_POS: 32, B_NEG: 7, AB_POS: 14, AB_NEG: 4, O_POS: 38, O_NEG: 9,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-SFH-004",
    name: "Saifee Hospital",
    shortName: "Saifee",
    type: "trust",
    zone: "South Mumbai",
    area: "Charni Road",
    location: { type: "Point", coordinates: [72.8182, 18.9525] },
    status: "busy",
    capacity: {
      icuBeds: { total: 44, available: 4 },
      emergencyBeds: { total: 24, available: 4 },
      ventilators: { total: 26, available: 3 },
    },
    specialists: {
      emergencyMedicine: 4, traumaSurgery: 2, cardiology: 4, neurology: 3,
      orthopedics: 3, pediatrics: 2, burnCare: 0, anesthesiology: 5, criticalCare: 4,
    },
    bloodAvailability: {
      A_POS: 15, A_NEG: 3, B_POS: 17, B_NEG: 3, AB_POS: 7, AB_NEG: 2, O_POS: 21, O_NEG: 4,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-HNR-005",
    name: "Sir H. N. Reliance Foundation Hospital and Research Centre",
    shortName: "Sir H. N. Reliance",
    type: "private",
    zone: "South Mumbai",
    area: "Girgaon",
    location: { type: "Point", coordinates: [72.8199, 18.9587] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 76, available: 16 },
      emergencyBeds: { total: 34, available: 10 },
      ventilators: { total: 44, available: 11 },
    },
    specialists: {
      emergencyMedicine: 7, traumaSurgery: 5, cardiology: 6, neurology: 5,
      orthopedics: 4, pediatrics: 4, burnCare: 1, anesthesiology: 8, criticalCare: 7,
    },
    bloodAvailability: {
      A_POS: 26, A_NEG: 6, B_POS: 30, B_NEG: 7, AB_POS: 12, AB_NEG: 4, O_POS: 36, O_NEG: 10,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-BCH-006",
    name: "Breach Candy Hospital Trust",
    shortName: "Breach Candy",
    type: "trust",
    zone: "South Mumbai",
    area: "Breach Candy",
    location: { type: "Point", coordinates: [72.8043, 18.9726] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 46, available: 8 },
      emergencyBeds: { total: 22, available: 6 },
      ventilators: { total: 24, available: 5 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 3, cardiology: 5, neurology: 3,
      orthopedics: 3, pediatrics: 3, burnCare: 0, anesthesiology: 5, criticalCare: 4,
    },
    bloodAvailability: {
      A_POS: 18, A_NEG: 4, B_POS: 21, B_NEG: 4, AB_POS: 9, AB_NEG: 2, O_POS: 26, O_NEG: 6,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },

  // --- South-Central / Mumbai Central / Byculla / Pedder Road / Tardeo (5) ---
  {
    code: "MUM-JAS-007",
    name: "Jaslok Hospital & Research Centre",
    shortName: "Jaslok",
    type: "trust",
    zone: "South Mumbai",
    area: "Pedder Road",
    location: { type: "Point", coordinates: [72.8097, 18.9716] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 68, available: 11 },
      emergencyBeds: { total: 30, available: 8 },
      ventilators: { total: 36, available: 7 },
    },
    specialists: {
      emergencyMedicine: 6, traumaSurgery: 4, cardiology: 5, neurology: 5,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 6, criticalCare: 5,
    },
    bloodAvailability: {
      A_POS: 22, A_NEG: 5, B_POS: 26, B_NEG: 6, AB_POS: 10, AB_NEG: 3, O_POS: 30, O_NEG: 8,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-BHT-008",
    name: "Bhatia Hospital",
    shortName: "Bhatia",
    type: "trust",
    zone: "South Mumbai",
    area: "Tardeo",
    location: { type: "Point", coordinates: [72.8135, 18.9657] },
    status: "busy",
    capacity: {
      icuBeds: { total: 30, available: 3 },
      emergencyBeds: { total: 20, available: 4 },
      ventilators: { total: 16, available: 2 },
    },
    specialists: {
      emergencyMedicine: 4, traumaSurgery: 2, cardiology: 3, neurology: 2,
      orthopedics: 3, pediatrics: 2, burnCare: 0, anesthesiology: 4, criticalCare: 3,
    },
    bloodAvailability: {
      A_POS: 12, A_NEG: 2, B_POS: 14, B_NEG: 2, AB_POS: 5, AB_NEG: 1, O_POS: 16, O_NEG: 3,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: false,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-JJH-009",
    name: "Sir J. J. Group of Hospitals",
    shortName: "Sir J. J. Hospital",
    type: "public",
    zone: "Central Mumbai",
    area: "Byculla",
    location: { type: "Point", coordinates: [72.8348, 18.9641] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 96, available: 12 },
      emergencyBeds: { total: 80, available: 18 },
      ventilators: { total: 55, available: 9 },
    },
    specialists: {
      emergencyMedicine: 8, traumaSurgery: 7, cardiology: 5, neurology: 5,
      orthopedics: 6, pediatrics: 5, burnCare: 3, anesthesiology: 10, criticalCare: 8,
    },
    bloodAvailability: {
      A_POS: 34, A_NEG: 7, B_POS: 40, B_NEG: 8, AB_POS: 16, AB_NEG: 4, O_POS: 46, O_NEG: 11,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-BYL-010",
    name: "B. Y. L. Nair Charitable Hospital",
    shortName: "Nair Hospital",
    type: "public",
    zone: "Central Mumbai",
    area: "Mumbai Central",
    location: { type: "Point", coordinates: [72.8219, 18.973] },
    status: "busy",
    capacity: {
      icuBeds: { total: 82, available: 6 },
      emergencyBeds: { total: 70, available: 10 },
      ventilators: { total: 46, available: 5 },
    },
    specialists: {
      emergencyMedicine: 7, traumaSurgery: 6, cardiology: 5, neurology: 4,
      orthopedics: 5, pediatrics: 4, burnCare: 2, anesthesiology: 9, criticalCare: 7,
    },
    bloodAvailability: {
      A_POS: 26, A_NEG: 5, B_POS: 30, B_NEG: 6, AB_POS: 12, AB_NEG: 3, O_POS: 38, O_NEG: 8,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-WCK-011",
    name: "Wockhardt Hospitals, Mumbai Central",
    shortName: "Wockhardt Central",
    type: "private",
    zone: "Central Mumbai",
    area: "Mumbai Central",
    location: { type: "Point", coordinates: [72.8245, 18.9759] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 64, available: 13 },
      emergencyBeds: { total: 26, available: 9 },
      ventilators: { total: 34, available: 8 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 4, cardiology: 6, neurology: 4,
      orthopedics: 3, pediatrics: 3, burnCare: 0, anesthesiology: 6, criticalCare: 5,
    },
    bloodAvailability: {
      A_POS: 20, A_NEG: 5, B_POS: 24, B_NEG: 5, AB_POS: 9, AB_NEG: 3, O_POS: 28, O_NEG: 7,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },

  // --- Central Mumbai: Parel / Mahim / Sion (4) ---
  {
    code: "MUM-KEM-012",
    name: "King Edward Memorial (KEM) Hospital",
    shortName: "KEM Hospital",
    type: "public",
    zone: "Central Mumbai",
    area: "Parel",
    location: { type: "Point", coordinates: [72.8418, 19.0017] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 110, available: 15 },
      emergencyBeds: { total: 90, available: 21 },
      ventilators: { total: 64, available: 11 },
    },
    specialists: {
      emergencyMedicine: 9, traumaSurgery: 8, cardiology: 6, neurology: 6,
      orthopedics: 7, pediatrics: 6, burnCare: 4, anesthesiology: 12, criticalCare: 9,
    },
    bloodAvailability: {
      A_POS: 42, A_NEG: 9, B_POS: 48, B_NEG: 10, AB_POS: 20, AB_NEG: 5, O_POS: 56, O_NEG: 14,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-GLN-013",
    name: "Gleneagles Hospital Mumbai (formerly Global Hospital)",
    shortName: "Gleneagles Parel",
    type: "private",
    zone: "Central Mumbai",
    area: "Parel",
    location: { type: "Point", coordinates: [72.8436, 19.0028] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 58, available: 12 },
      emergencyBeds: { total: 24, available: 8 },
      ventilators: { total: 32, available: 9 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 4, cardiology: 5, neurology: 4,
      orthopedics: 3, pediatrics: 2, burnCare: 0, anesthesiology: 6, criticalCare: 6,
    },
    bloodAvailability: {
      A_POS: 19, A_NEG: 4, B_POS: 22, B_NEG: 5, AB_POS: 9, AB_NEG: 2, O_POS: 27, O_NEG: 6,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: false, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-PDH-014",
    name: "P. D. Hinduja National Hospital & Medical Research Centre",
    shortName: "Hinduja Mahim",
    type: "trust",
    zone: "Central Mumbai",
    area: "Mahim",
    location: { type: "Point", coordinates: [72.8386, 19.0332] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 72, available: 10 },
      emergencyBeds: { total: 32, available: 7 },
      ventilators: { total: 40, available: 8 },
    },
    specialists: {
      emergencyMedicine: 6, traumaSurgery: 4, cardiology: 6, neurology: 5,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 7, criticalCare: 6,
    },
    bloodAvailability: {
      A_POS: 25, A_NEG: 6, B_POS: 29, B_NEG: 6, AB_POS: 11, AB_NEG: 3, O_POS: 34, O_NEG: 8,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-SIO-015",
    name: "Lokmanya Tilak Municipal General (Sion) Hospital",
    shortName: "Sion Hospital",
    type: "public",
    zone: "Central Mumbai",
    area: "Sion",
    location: { type: "Point", coordinates: [72.8599, 19.0364] },
    status: "busy",
    capacity: {
      icuBeds: { total: 104, available: 8 },
      emergencyBeds: { total: 88, available: 12 },
      ventilators: { total: 60, available: 6 },
    },
    specialists: {
      emergencyMedicine: 9, traumaSurgery: 9, cardiology: 5, neurology: 5,
      orthopedics: 7, pediatrics: 5, burnCare: 4, anesthesiology: 11, criticalCare: 8,
    },
    bloodAvailability: {
      A_POS: 38, A_NEG: 8, B_POS: 44, B_NEG: 9, AB_POS: 18, AB_NEG: 4, O_POS: 52, O_NEG: 12,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },

  // --- Western Suburbs (7) ---
  {
    code: "MUM-LIL-016",
    name: "Lilavati Hospital and Research Centre",
    shortName: "Lilavati",
    type: "trust",
    zone: "Western Suburbs",
    area: "Bandra West",
    location: { type: "Point", coordinates: [72.8292, 19.051] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 78, available: 13 },
      emergencyBeds: { total: 36, available: 9 },
      ventilators: { total: 42, available: 9 },
    },
    specialists: {
      emergencyMedicine: 7, traumaSurgery: 5, cardiology: 6, neurology: 5,
      orthopedics: 4, pediatrics: 4, burnCare: 1, anesthesiology: 7, criticalCare: 6,
    },
    bloodAvailability: {
      A_POS: 27, A_NEG: 6, B_POS: 31, B_NEG: 7, AB_POS: 12, AB_NEG: 3, O_POS: 37, O_NEG: 9,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-HFH-017",
    name: "Holy Family Hospital",
    shortName: "Holy Family",
    type: "trust",
    zone: "Western Suburbs",
    area: "Bandra West",
    location: { type: "Point", coordinates: [72.8273, 19.0551] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 36, available: 7 },
      emergencyBeds: { total: 22, available: 7 },
      ventilators: { total: 20, available: 5 },
    },
    specialists: {
      emergencyMedicine: 4, traumaSurgery: 3, cardiology: 3, neurology: 2,
      orthopedics: 3, pediatrics: 3, burnCare: 0, anesthesiology: 4, criticalCare: 3,
    },
    bloodAvailability: {
      A_POS: 14, A_NEG: 3, B_POS: 16, B_NEG: 3, AB_POS: 6, AB_NEG: 2, O_POS: 20, O_NEG: 4,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: false,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-BHA-018",
    name: "K. B. Bhabha Municipal General Hospital",
    shortName: "Bhabha Bandra",
    type: "public",
    zone: "Western Suburbs",
    area: "Bandra West",
    location: { type: "Point", coordinates: [72.8335, 19.0574] },
    status: "busy",
    capacity: {
      icuBeds: { total: 30, available: 3 },
      emergencyBeds: { total: 42, available: 8 },
      ventilators: { total: 18, available: 2 },
    },
    specialists: {
      emergencyMedicine: 4, traumaSurgery: 3, cardiology: 2, neurology: 1,
      orthopedics: 3, pediatrics: 3, burnCare: 1, anesthesiology: 4, criticalCare: 2,
    },
    bloodAvailability: {
      A_POS: 12, A_NEG: 2, B_POS: 15, B_NEG: 2, AB_POS: 6, AB_NEG: 1, O_POS: 18, O_NEG: 4,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: false, strokeUnit: false,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-NAN-019",
    name: "Nanavati Max Super Speciality Hospital",
    shortName: "Nanavati Max",
    type: "private",
    zone: "Western Suburbs",
    area: "Vile Parle West",
    location: { type: "Point", coordinates: [72.84, 19.0958] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 84, available: 15 },
      emergencyBeds: { total: 36, available: 11 },
      ventilators: { total: 46, available: 10 },
    },
    specialists: {
      emergencyMedicine: 7, traumaSurgery: 5, cardiology: 6, neurology: 5,
      orthopedics: 5, pediatrics: 4, burnCare: 2, anesthesiology: 8, criticalCare: 7,
    },
    bloodAvailability: {
      A_POS: 26, A_NEG: 6, B_POS: 30, B_NEG: 6, AB_POS: 12, AB_NEG: 3, O_POS: 35, O_NEG: 9,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-CPR-020",
    name: "Dr. R. N. Cooper Municipal General Hospital",
    shortName: "Cooper Hospital",
    type: "public",
    zone: "Western Suburbs",
    area: "Vile Parle West",
    location: { type: "Point", coordinates: [72.8358, 19.1084] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 68, available: 10 },
      emergencyBeds: { total: 62, available: 15 },
      ventilators: { total: 38, available: 7 },
    },
    specialists: {
      emergencyMedicine: 6, traumaSurgery: 5, cardiology: 3, neurology: 3,
      orthopedics: 5, pediatrics: 4, burnCare: 2, anesthesiology: 7, criticalCare: 5,
    },
    bloodAvailability: {
      A_POS: 22, A_NEG: 5, B_POS: 26, B_NEG: 5, AB_POS: 10, AB_NEG: 2, O_POS: 32, O_NEG: 7,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: false, strokeUnit: false,
      burnUnit: true, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-KDA-021",
    name: "Kokilaben Dhirubhai Ambani Hospital & Medical Research Institute",
    shortName: "Kokilaben Ambani",
    type: "private",
    zone: "Western Suburbs",
    area: "Andheri West",
    location: { type: "Point", coordinates: [72.8251, 19.1311] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 120, available: 22 },
      emergencyBeds: { total: 48, available: 14 },
      ventilators: { total: 68, available: 16 },
    },
    specialists: {
      emergencyMedicine: 9, traumaSurgery: 6, cardiology: 8, neurology: 7,
      orthopedics: 6, pediatrics: 5, burnCare: 2, anesthesiology: 10, criticalCare: 9,
    },
    bloodAvailability: {
      A_POS: 36, A_NEG: 8, B_POS: 42, B_NEG: 9, AB_POS: 16, AB_NEG: 5, O_POS: 48, O_NEG: 12,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: true,
    },
  },
  {
    code: "MUM-SHH-022",
    name: "SevenHills Hospital",
    shortName: "SevenHills",
    type: "private",
    zone: "Western Suburbs",
    area: "Andheri East",
    location: { type: "Point", coordinates: [72.8795, 19.1175] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 60, available: 11 },
      emergencyBeds: { total: 34, available: 12 },
      ventilators: { total: 32, available: 8 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 4, cardiology: 4, neurology: 3,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 5, criticalCare: 5,
    },
    bloodAvailability: {
      A_POS: 18, A_NEG: 4, B_POS: 22, B_NEG: 4, AB_POS: 8, AB_NEG: 2, O_POS: 26, O_NEG: 6,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },

  // --- Eastern Suburbs (3) ---
  {
    code: "MUM-LHH-023",
    name: "Dr. L. H. Hiranandani Hospital",
    shortName: "Hiranandani Powai",
    type: "private",
    zone: "Eastern Suburbs",
    area: "Powai",
    location: { type: "Point", coordinates: [72.9168, 19.1212] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 52, available: 9 },
      emergencyBeds: { total: 26, available: 8 },
      ventilators: { total: 28, available: 6 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 3, cardiology: 4, neurology: 4,
      orthopedics: 3, pediatrics: 3, burnCare: 0, anesthesiology: 5, criticalCare: 4,
    },
    bloodAvailability: {
      A_POS: 17, A_NEG: 4, B_POS: 20, B_NEG: 4, AB_POS: 8, AB_NEG: 2, O_POS: 24, O_NEG: 5,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-RAJ-024",
    name: "Rajawadi Municipal General Hospital",
    shortName: "Rajawadi",
    type: "public",
    zone: "Eastern Suburbs",
    area: "Ghatkopar East",
    location: { type: "Point", coordinates: [72.9012, 19.0787] },
    status: "busy",
    capacity: {
      icuBeds: { total: 42, available: 4 },
      emergencyBeds: { total: 54, available: 9 },
      ventilators: { total: 24, available: 3 },
    },
    specialists: {
      emergencyMedicine: 5, traumaSurgery: 4, cardiology: 2, neurology: 2,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 5, criticalCare: 3,
    },
    bloodAvailability: {
      A_POS: 16, A_NEG: 3, B_POS: 19, B_NEG: 3, AB_POS: 7, AB_NEG: 2, O_POS: 23, O_NEG: 5,
    },
    capabilities: {
      traumaLevel: "Level 2", emergencyRoom24x7: true, cathLab: false, strokeUnit: false,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: false,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
  {
    code: "MUM-FRT-025",
    name: "Fortis Hospital, Mulund",
    shortName: "Fortis Mulund",
    type: "private",
    zone: "Eastern Suburbs",
    area: "Mulund West",
    location: { type: "Point", coordinates: [72.9422, 19.1622] },
    status: "accepting",
    capacity: {
      icuBeds: { total: 74, available: 14 },
      emergencyBeds: { total: 32, available: 10 },
      ventilators: { total: 42, available: 10 },
    },
    specialists: {
      emergencyMedicine: 6, traumaSurgery: 5, cardiology: 6, neurology: 5,
      orthopedics: 4, pediatrics: 3, burnCare: 1, anesthesiology: 7, criticalCare: 6,
    },
    bloodAvailability: {
      A_POS: 23, A_NEG: 5, B_POS: 27, B_NEG: 6, AB_POS: 11, AB_NEG: 3, O_POS: 33, O_NEG: 8,
    },
    capabilities: {
      traumaLevel: "Level 1", emergencyRoom24x7: true, cathLab: true, strokeUnit: true,
      burnUnit: false, nicu: true, ctScan24x7: true, mri24x7: true,
      bloodBank24x7: true, dialysis: true, ambulanceBay: true, helipad: false,
    },
  },
];

const seedHospitals = async () => {
  console.log("=============================================================");
  console.log("Golden Hour — Mumbai Hospitals Seed Script");
  console.log("NOTE: Capacity, specialists, blood units & status values are");
  console.log("      SIMULATED for prototype demonstration ONLY.");
  console.log("=============================================================");

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is not set in backend/.env");
  }

  await connectDB();
  await Hospital.init();

  let inserted = 0;
  let updated = 0;
  const errors = [];
  const now = new Date();

  for (const data of mumbaiHospitals) {
    try {
      const payload = {
        ...data,
        city: "Mumbai",
        isSimulatedData: true,
        dataSource: "SIMULATED_PROTOTYPE_DATA",
        capacityNote: SIMULATED_NOTE,
        lastSimulatedUpdate: now,
      };

      const result = await Hospital.updateOne(
        { code: payload.code },
        { $set: payload },
        { upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );

      if (result.upsertedCount > 0) {
        inserted += 1;
      } else if (result.matchedCount > 0) {
        updated += 1;
      }
    } catch (err) {
      errors.push({ code: data.code, name: data.name, error: err.message });
    }
  }

  const totalInDb = await Hospital.countDocuments();

  console.log(`Hospitals processed : ${mumbaiHospitals.length}`);
  console.log(`Newly inserted      : ${inserted}`);
  console.log(`Updated (existing)  : ${updated}`);
  console.log(`Total in collection : ${totalInDb}`);
  console.log(`Errors              : ${errors.length}`);

  if (errors.length > 0) {
    console.error("Seed errors:", JSON.stringify(errors, null, 2));
    process.exitCode = 1;
  }
};

seedHospitals()
  .catch((err) => {
    console.error("Seed script failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB();
  });
