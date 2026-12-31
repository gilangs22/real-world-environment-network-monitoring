const express = require("express");
const router = express.Router();

const controller = require("../controllers/ipSyncController");

router.get("/", controller.getStatus);
router.get("/binding", controller.getBinding);
router.post("/run", controller.runNow);

module.exports = router;
