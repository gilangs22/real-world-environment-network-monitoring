const zabbix = require("./zabbixService");
const arp = require("./mikrotikArpService");
const settingsService = require("./settingsService");

/**
 * Gabungkan data dashboard + host + problem + taxonomy ARP menjadi
 * SATU respons dengan cache singkat.
 *
 * Tujuan: frontend cukup polling 1 endpoint, bukan 3-4 endpoint
 * yang masing-masing memanggil Zabbix.
 */


function cacheMs() {
  return Math.max(1000, Number(settingsService.getActive().monitorMs) || 5000);
}

const cache = {
  data: null,
  fetchedAt: 0,
  inFlight: null,
  lastError: null,
};

function buildComposition(entries) {
  const byCategory = {};
  const byMode = {};
  const byBuilding = {};

  for (const e of entries) {
    const cat = e.category || "client";
    byCategory[cat] = (byCategory[cat] || 0) + 1;

    const mode = e.mode || "client";
    byMode[mode] = (byMode[mode] || 0) + 1;

    const b = e.buildingShort || e.building || "Lainnya";
    byBuilding[b] = (byBuilding[b] || 0) + 1;
  }

  return { byCategory, byMode, byBuilding };
}

async function fetchFresh() {
  const [{ dashboard, hosts, problems }, arpEntries] = await Promise.all([
    zabbix.getOverviewData(),
    arp.getArpEntries(),
  ]);

  const taxonomy = arp.getTaxonomy ? arp.getTaxonomy() : null;
  const arpMeta = arp.getArpMeta ? arp.getArpMeta() : null;

  return {
    dashboard,
    hosts,
    problems,
    taxonomy,
    arpMeta,
    composition: buildComposition(arpEntries),
    generatedAt: new Date().toISOString(),
  };
}

async function getOverview({ force = false } = {}) {
  const now = Date.now();

  if (!force && cache.data && now - cache.fetchedAt < cacheMs()) {
    return { ...cache.data, cached: true };
  }

  if (cache.inFlight) {
    const data = await cache.inFlight;
    return { ...data, cached: true };
  }

  cache.inFlight = fetchFresh()
    .then((data) => {
      cache.data = data;
      cache.fetchedAt = Date.now();
      cache.lastError = null;
      return data;
    })
    .catch((err) => {
      cache.lastError = err && err.message ? err.message : String(err);
      console.error("[OVERVIEW] Gagal memuat:", cache.lastError);
      if (cache.data) return cache.data;
      throw err;
    })
    .finally(() => {
      cache.inFlight = null;
    });

  const data = await cache.inFlight;
  return { ...data, cached: false };
}

function getMeta() {
  return {
    cachedAt: cache.fetchedAt ? new Date(cache.fetchedAt).toISOString() : null,
    cacheMs: cacheMs(),
    lastError: cache.lastError,
    hasData: Boolean(cache.data),
  };
}

module.exports = { getOverview, getMeta };
