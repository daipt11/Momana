import { NextResponse } from "next/server";
import { getProviderConnectionById, getProviderNodeById } from "@/models";
import {
  MAX_REDEEM_KEYS_PER_REQUEST,
  NGHIMMO_REDEEM_APPLY_URL,
  isNghimmoBaseUrl,
  maskKey,
  parseRedeemKeys,
} from "@/shared/constants/nghimmo";

export const dynamic = "force-dynamic";

async function applyRedeemKey(targetKey, redeemKey) {
  try {
    const res = await fetch(NGHIMMO_REDEEM_APPLY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_key: targetKey, redeem_key: redeemKey }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error?.message || `Top-up failed (HTTP ${res.status})` };
    }
    return { ok: true, after: data.after || null };
  } catch (error) {
    return { ok: false, error: error?.name === "TimeoutError" ? "Top-up timed out" : "Cannot reach top-up server" };
  }
}

// POST /api/providers/:id/topup - Stack Nghimmo redeem keys onto this connection's API key.
// Body: { redeemKeys: string | string[] }. Results are in input order; keys are only returned masked.
export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const connection = await getProviderConnectionById(id);
    if (!connection) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }
    const node = await getProviderNodeById(connection.provider);
    const baseUrl = node?.baseUrl || connection.providerSpecificData?.baseUrl;
    if (!isNghimmoBaseUrl(baseUrl)) {
      return NextResponse.json({ error: "Top-up is only available for Nghimmo providers" }, { status: 400 });
    }
    if (!connection.apiKey) {
      return NextResponse.json({ error: "Connection has no API key" }, { status: 400 });
    }

    const body = await request.json();
    const redeemKeys = parseRedeemKeys(body.redeemKeys);
    if (redeemKeys.length === 0) {
      return NextResponse.json({ error: "No valid redeem keys (format sk-...)" }, { status: 400 });
    }
    if (redeemKeys.length > MAX_REDEEM_KEYS_PER_REQUEST) {
      return NextResponse.json({ error: `At most ${MAX_REDEEM_KEYS_PER_REQUEST} keys per request` }, { status: 400 });
    }

    const results = [];
    let after = null;
    // Sequential on purpose: each top-up changes the target key's balance.
    for (const redeemKey of redeemKeys) {
      if (redeemKey === connection.apiKey) {
        results.push({ key: maskKey(redeemKey), ok: false, error: "Same as the connection's key" });
        continue;
      }
      const applied = await applyRedeemKey(connection.apiKey, redeemKey);
      if (applied.ok) after = applied.after || after;
      results.push({ key: maskKey(redeemKey), ok: applied.ok, ...(applied.ok ? {} : { error: applied.error }) });
    }

    const applied = results.filter((r) => r.ok).length;
    return NextResponse.json({ applied, failed: results.length - applied, results, after });
  } catch (error) {
    console.log("Error topping up connection:", error?.message);
    return NextResponse.json({ error: "Failed to top up connection" }, { status: 500 });
  }
}
