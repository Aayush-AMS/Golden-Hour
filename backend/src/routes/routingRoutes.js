const express = require("express");
const { calculateRoute } = require("../controllers/routingController");

const router = express.Router();

router.post("/route", calculateRoute);

module.exports = router;
