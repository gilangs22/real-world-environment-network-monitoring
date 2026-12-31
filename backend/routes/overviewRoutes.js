const express = require("express");
const router = express.Router();

const { fetchOverview } = require("../controllers/overviewController");

router.get("/", fetchOverview);

module.exports = router;
