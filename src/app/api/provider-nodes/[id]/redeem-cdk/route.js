import { NextResponse } from "next/server";
import { createProviderConnection, getProviderConnections, getProviderNodeById } from "@/models";
import {
  MAX_CDK_CODES_PER_REQUEST,
  TEAMSOCLO_REDEEM_URL,
  isTeamsocloBaseUrl,
  parseCdkCodes,
} from "@/shared/constants/teamsoclo";

export const dynamic = "force-dynamic";

async function redeemCode(code) {
  try {
    const res = await fetch(TEAMSOCLO_REDEEM_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok || !data.key) {
      return { ok: false, error: data?.error || `Redeem failed (HTTP ${res.status})` };
    }
    return { ok: true, key: data.key, product: data.product || null, reused: !!data.topup };
  } catch (error) {
    return { ok: false, error: error?.name === "TimeoutError" ? "Redeem timed out" : "Cannot reach redeem server" };
  }
}

// POST /api/provider-nodes/:id/redeem-cdk - Redeem Teamsoclo CDK codes and add the keys as connections.
// Body: { codes: string | string[], defaultModel?: string }. Response never contains API keys.
export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const node = await getProviderNodeById(id);
    if (!node) {
      return NextResponse.json({ error: "Provider node not found" }, { status: 404 });
    }
    if (!isTeamsocloBaseUrl(node.baseUrl)) {
      return NextResponse.json({ error: "CDK redeem is only available for Teamsoclo providers" }, { status: 400 });
    }

    const body = await request.json();
    const codes = parseCdkCodes(body.codes);
    if (codes.length === 0) {
      return NextResponse.json({ error: "No valid CDK codes (format TSL-XXXX-XXXX-XXXX)" }, { status: 400 });
    }
    if (codes.length > MAX_CDK_CODES_PER_REQUEST) {
      return NextResponse.json({ error: `At most ${MAX_CDK_CODES_PER_REQUEST} codes per request` }, { status: 400 });
    }

    const existing = await getProviderConnections({ provider: id });
    const existingKeys = new Set(existing.map((c) => c.apiKey).filter(Boolean));
    const defaultModel = typeof body.defaultModel === "string" && body.defaultModel.trim() ? body.defaultModel.trim() : null;

    const results = [];
    // Sequential on purpose: the redeem server rate-limits bursts.
    for (const code of codes) {
      const redeemed = await redeemCode(code);
      if (!redeemed.ok) {
        results.push({ code, ok: false, error: redeemed.error });
        continue;
      }
      if (existingKeys.has(redeemed.key)) {
        results.push({ code, ok: false, error: "Key already added to this provider" });
        continue;
      }
      try {
        await createProviderConnection({
          provider: id,
          authType: "apikey",
          name: `CDK ${code}`,
          apiKey: redeemed.key,
          globalPriority: null,
          defaultModel,
          providerSpecificData: {
            prefix: node.prefix,
            apiType: node.apiType,
            baseUrl: node.baseUrl,
            nodeName: node.name,
            connectionProxyEnabled: false,
            connectionProxyUrl: "",
            connectionNoProxy: "",
          },
          isActive: true,
          testStatus: "unknown",
          allowOverwrite: false,
        });
        existingKeys.add(redeemed.key);
        results.push({ code, ok: true, product: redeemed.product, reused: redeemed.reused });
      } catch (error) {
        const msg = error?.code === "PROVIDER_NAME_CONFLICT" ? "A connection for this code already exists" : "Failed to save connection";
        results.push({ code, ok: false, error: msg });
      }
    }

    const added = results.filter((r) => r.ok).length;
    return NextResponse.json({ added, failed: results.length - added, results });
  } catch (error) {
    console.log("Error redeeming CDK codes:", error?.message);
    return NextResponse.json({ error: "Failed to redeem CDK codes" }, { status: 500 });
  }
}
