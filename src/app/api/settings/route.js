import { NextResponse } from "next/server";
import { normalizeCliToolPaths } from "@/lib/cliToolPaths";
import { getSettings, updateSettings } from "@/lib/localDb";
import { resetComboRotation } from "open-sse/services/combo.js";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SETTINGS_RESPONSE_HEADERS = {
  "Cache-Control": "no-store"
};

// Secrets must never be mass-assigned from request body (CWE-915)
const PROTECTED_SETTING_KEYS = ["password"];
const REMOVED_SETTING_KEYS = new Set([
  "fallbackStrategy", "stickyRoundRobinLimit", "comboStrategy", "comboStickyRoundRobinLimit",
  "authMode", "ssoType", "outboundNoProxy", "dnsToolEnabled", "quotaVisibility",
]);
const REMOVED_SETTING_PREFIX = /^(rtk|headroom|caveman|ponytail|customPrompt|pxpipe|oidc|saml|outboundProxy|mitm)/;

export async function GET() {
  try {
    const settings = await getSettings();
    const { password, ...safeSettings } = settings;

    const enableRequestLogs = process.env.ENABLE_REQUEST_LOGS === "true";
    const enableTranslator = process.env.ENABLE_TRANSLATOR === "true";

    return NextResponse.json({
      ...safeSettings,
      enableRequestLogs,
      enableTranslator,
      hasPassword: !!password
    }, { headers: SETTINGS_RESPONSE_HEADERS });
  } catch (error) {
    console.log("Error getting settings:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const body = await request.json();

    // Strip protected secrets before any internal handling sets them
    for (const key of PROTECTED_SETTING_KEYS) delete body[key];

    for (const key of Object.keys(body)) {
      if (REMOVED_SETTING_KEYS.has(key) || REMOVED_SETTING_PREFIX.test(key)) delete body[key];
    }

    if (Object.prototype.hasOwnProperty.call(body, "cliToolPaths")) {
      try {
        body.cliToolPaths = normalizeCliToolPaths(body.cliToolPaths);
      } catch (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    // If updating password, hash it
    if (body.newPassword) {
      const settings = await getSettings();
      const currentHash = settings.password;

      // Verify current password if it exists
      if (currentHash) {
        if (!body.currentPassword) {
          return NextResponse.json({ error: "Current password required" }, { status: 400 });
        }
        const isValid = await bcrypt.compare(body.currentPassword, currentHash);
        if (!isValid) {
          return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
        }
      } else {
        // First time setting password, no current password needed
        // Allow empty currentPassword or default "123456"
        if (body.currentPassword && body.currentPassword !== "123456") {
           return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
        }
      }

      const salt = await bcrypt.genSalt(10);
      body.password = await bcrypt.hash(body.newPassword, salt);
      delete body.newPassword;
      delete body.currentPassword;
    }

    const settings = await updateSettings(body);

    // Invalidate combo rotation state when strategy settings change
    if (Object.prototype.hasOwnProperty.call(body, "comboStrategies")) {
      resetComboRotation();
    }

    const { password, ...safeSettings } = settings;
    return NextResponse.json(safeSettings, { headers: SETTINGS_RESPONSE_HEADERS });
  } catch (error) {
    console.log("Error updating settings:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
