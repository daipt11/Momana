import { NextResponse } from "next/server";
import { generateAuthData, exchangeTokens } from "@/lib/oauth/providers";
import { createProviderConnection } from "@/models";
import {
  startXaiProxy, stopXaiProxy, registerXaiSession,
  getXaiSessionStatus, clearXaiSession,
} from "@/lib/oauth/utils/server";

async function completeXaiManualCode(code, state) {
  const session = state ? getXaiSessionStatus(state) : null;
  if (!session) {
    throw new Error("xAI OAuth session not found; restart the login flow and paste the code again");
  }
  if (!code) throw new Error("Missing xAI authorization code");

  try {
    const tokenData = await exchangeTokens(
      "xai",
      code,
      session.redirectUri,
      session.codeVerifier,
      state
    );
    const connection = await createProviderConnection({
      provider: "xai",
      authType: "oauth",
      ...tokenData,
      expiresAt: tokenData.expiresIn
        ? new Date(Date.now() + tokenData.expiresIn * 1000).toISOString()
        : null,
      testStatus: "active",
    });
    clearXaiSession(state);
    stopXaiProxy();
    return {
      id: connection.id,
      provider: connection.provider,
      email: connection.email,
      displayName: connection.displayName,
    };
  } catch (err) {
    clearXaiSession(state);
    stopXaiProxy();
    throw err;
  }
}

export async function GET(request, { params }) {
  try {
    const { provider, action } = await params;
    if (provider !== "xai") return NextResponse.json({ error: "Unknown OAuth provider" }, { status: 400 });
    const { searchParams } = new URL(request.url);
    if (action === "authorize") {
      const redirectUri = searchParams.get("redirect_uri") || "http://localhost:8080/callback";
      return NextResponse.json(await generateAuthData(provider, redirectUri));
    }
    if (action === "start-proxy") {
      const appPort = searchParams.get("app_port");
      if (!appPort) return NextResponse.json({ error: "Missing app_port" }, { status: 400 });
      const state = searchParams.get("state");
      const codeVerifier = searchParams.get("code_verifier");
      const redirectUri = searchParams.get("redirect_uri");
      const result = await startXaiProxy(Number(appPort));
      const serverSide = !!(result.success && state && codeVerifier && redirectUri &&
        registerXaiSession({ state, codeVerifier, redirectUri }));
      return NextResponse.json({ ...result, serverSide });
    }
    if (action === "poll-status") {
      const state = searchParams.get("state");
      if (!state) return NextResponse.json({ error: "Missing state" }, { status: 400 });
      const session = getXaiSessionStatus(state);
      if (!session) return NextResponse.json({ status: "unknown" });
      if (session.status === "done" || session.status === "error") {
        const payload = { ...session };
        clearXaiSession(state);
        return NextResponse.json(payload);
      }
      return NextResponse.json({ status: session.status });
    }
    if (action === "stop-proxy") {
      stopXaiProxy();
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.log("OAuth GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request, { params }) {
  try {
    const { provider, action } = await params;
    if (provider !== "xai") return NextResponse.json({ error: "Unknown OAuth provider" }, { status: 400 });
    let body;
    try { body = await request.json(); } catch {
      return NextResponse.json({ error: "Invalid or empty request body" }, { status: 400 });
    }
    if (action === "manual-code") {
      const connection = await completeXaiManualCode(String(body.code || "").trim(), String(body.state || "").trim());
      return NextResponse.json({ success: true, connection });
    }
    if (action === "exchange") {
      const { code, redirectUri, codeVerifier, state } = body;
      const tokenData = await exchangeTokens(provider, code, redirectUri, codeVerifier, state);
      const connection = await createProviderConnection({
        provider, authType: "oauth", ...tokenData,
        expiresAt: tokenData.expiresIn ? new Date(Date.now() + tokenData.expiresIn * 1000).toISOString() : null,
        testStatus: "active",
      });
      return NextResponse.json({ success: true, connection: {
        id: connection.id, provider: connection.provider, email: connection.email, displayName: connection.displayName,
      } });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.log("OAuth POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
