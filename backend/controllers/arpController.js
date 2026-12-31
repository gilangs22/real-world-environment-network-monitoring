const mikrotikArp = require("../services/mikrotikArpService");

async function getArpEntries(req, res) {
  try {
    const entries = await mikrotikArp.getArpEntries();
    const meta = mikrotikArp.getArpMeta();

    res.status(200).json({
      success: true,
      count: entries.length,
      checkedAt: meta.checkedAt || new Date().toISOString(),
      meta,
      taxonomy: mikrotikArp.getTaxonomy ? mikrotikArp.getTaxonomy() : null,
      data: entries,
    });
  } catch (error) {
    console.error("Gagal mengambil data ARP:", error.message);

    res.status(502).json({
      success: false,
      message: "Gagal mengambil data ARP dari router",
      meta: mikrotikArp.getArpMeta ? mikrotikArp.getArpMeta() : undefined,
    });
  }
}

module.exports = { getArpEntries };
