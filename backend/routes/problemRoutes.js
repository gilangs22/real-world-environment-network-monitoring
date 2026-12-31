const express = require("express");
const router = express.Router();

const { fetchProblems } = require("../controllers/problemController");

router.get("/", fetchProblems);

module.exports = router;