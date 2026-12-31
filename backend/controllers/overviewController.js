const overview = require("../services/overviewService");

async function fetchOverview(req, res) {
  try {
    const force = String(req.query.force || "") === "1";
    const data = await overview.getOverview({ force });

    res.json({
      success: true,
      ...data,
      meta: overview.getMeta(),
    });
  } catch (err) {
    console.error("Gagal memuat overview:", err.message);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
}

module.exports = { fetchOverview };
