const ipSync = require("../services/ipSyncService");

async function getStatus(req, res) {
  try {
    res.json({ success: true, data: ipSync.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function runNow(req, res) {
  try {
    const result = await ipSync.runSync({ force: true });
    res.json({ success: true, data: result, status: ipSync.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getBinding(req, res) {
  try {
    const data = await ipSync.getBindingOverview();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = { getStatus, runNow, getBinding };
