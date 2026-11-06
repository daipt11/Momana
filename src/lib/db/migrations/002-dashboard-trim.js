// Dashboard trim: combo metadata columns + drop settings of removed features
// (token saver, MITM, SSO, outbound proxy, global routing strategy, quota UI),
// so nothing hidden keeps steering traffic. Removed strategy keys fall back to code defaults.

const COMBO_COLUMNS = {
  displayName: "TEXT",
  notes: "TEXT",
  sortOrder: "INTEGER NOT NULL DEFAULT 0",
};

const REMOVED_SETTING_KEY = /^(rtk|headroom|caveman|ponytail|customPrompt|pxpipe|oidc|saml|outboundProxy|mitm)/;
const REMOVED_SETTING_KEYS = new Set([
  "fallbackStrategy", "stickyRoundRobinLimit", "comboStrategy", "comboStickyRoundRobinLimit",
  "outboundNoProxy", "dnsToolEnabled", "ssoType", "quotaVisibility",
]);

export default {
  version: 2,
  name: "dashboard-trim",
  up(db) {
    const hasTable = (t) => !!db.get(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [t]);
    if (hasTable("combos")) addComboColumns(db);
    if (hasTable("settings")) cleanSettings(db);
  },
};

function addComboColumns(db) {
  // Columns may already exist (fresh DB: 001 builds combos from current TABLES).
  const existing = new Set(db.all(`PRAGMA table_info(combos)`).map((c) => c.name));
  const added = [];
  for (const [col, type] of Object.entries(COMBO_COLUMNS)) {
    if (!existing.has(col)) {
      db.exec(`ALTER TABLE combos ADD COLUMN ${col} ${type}`);
      added.push(col);
    }
  }
  if (added.includes("sortOrder")) {
    const ids = db.all(`SELECT id FROM combos ORDER BY createdAt ASC, id ASC`);
    ids.forEach((r, i) => db.run(`UPDATE combos SET sortOrder = ? WHERE id = ?`, [i, r.id]));
  }
}

function cleanSettings(db) {
  const row = db.get(`SELECT data FROM settings WHERE id = 1`);
  if (!row) return;
  let data;
  try { data = JSON.parse(row.data); } catch { return; }
  for (const key of Object.keys(data)) {
    if (REMOVED_SETTING_KEYS.has(key) || REMOVED_SETTING_KEY.test(key)) delete data[key];
  }
  if ("authMode" in data && data.authMode !== "password") data.authMode = "password";
  db.run(`UPDATE settings SET data = ? WHERE id = 1`, [JSON.stringify(data)]);
}
