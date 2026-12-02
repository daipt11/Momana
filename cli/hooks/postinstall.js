#!/usr/bin/env node

// Postinstall: warm-up SQLite deps into ~/.momana/runtime so the first
// `momana` start doesn't need network. Failure here is non-fatal —
// cli.js will retry at runtime if anything is missing.
// On-demand CLI commands can skip runtime warm-up.
if (process.env.npm_command === "exec") process.exit(0);

const { ensureSqliteRuntime } = require("./sqliteRuntime");
const { ensureTrayRuntime } = require("./trayRuntime");

try {
  ensureSqliteRuntime({ silent: false });
  console.log("[momana] runtime SQLite deps ready");
} catch (e) {
  console.warn(`[momana] runtime warm-up skipped: ${e.message}`);
}

try {
  ensureTrayRuntime({ silent: false });
} catch (e) {
  console.warn(`[momana] tray runtime skipped: ${e.message}`);
}

process.exit(0);
