const settings = require("../services/settingsService");

function getSettings(req, res) {
  try {
    res.json({ success: true, data: settings.getPublic() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

function updateSettings(req, res) {
  try {
    const data = settings.setPreset(req.body?.preset);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
}

module.exports = { getSettings, updateSettings };
