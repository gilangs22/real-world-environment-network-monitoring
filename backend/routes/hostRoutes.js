const express = require("express");

const router = express.Router();

const controller = require("../controllers/hostController");

router.get("/hosts", controller.getHosts);

router.post("/hosts", controller.createHost);

router.put("/hosts/:hostid", controller.updateHost);

router.delete("/hosts/:hostid", controller.deleteHost);

router.get("/hosts/:hostid", controller.getHost);

router.get(
    "/hosts/:hostid/performance",
    controller.getPerformance
);

router.get(
    "/hosts/:hostid/performance/history",
    controller.getPerformanceHistory
);

router.get("/live/latency", controller.getLatency);

module.exports = router;
