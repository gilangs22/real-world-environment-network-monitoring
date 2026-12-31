const express = require("express");
const router = express.Router();

const controller = require("../controllers/arpController");

router.get("/", controller.getArpEntries);

module.exports = router;