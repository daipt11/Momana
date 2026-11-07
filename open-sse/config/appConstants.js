import {  PROVIDER_OAUTH } from "./providers.js";

// Nous Portal requires attribution for some API-key models. Use a neutral
// router identity rather than exposing a credential or claiming another client.
export const NOUS_ATTRIBUTION = {
  hostname: "inference-api.nousresearch.com",
  chatCompletionsPath: "/v1/chat/completions",
  tags: ["product=9router", "client=9router", "user=9router"],
};

// === Gemini CLI === derive từ registry gemini-cli.transport

// === Codex CLI === derive từ registry codex.transport

// Map Node arch to Gemini CLI arch string (x64/x86/arm64/...)

// === GitHub Copilot ===
// Derive từ registry github.transport.copilot

// === Antigravity enums ===

// Internal anti-loop header
export const INTERNAL_REQUEST_HEADER = { name: "x-request-source", value: "local" };

// Suffix added to client tools when forwarding to Antigravity provider (anti-ban cloaking)

// Suffix added to client tools when forwarding to Claude provider (anti-ban cloaking)

// CC native default tools — these are Claude Code's own tools, kept as decoys
// Client tools matching these names are skipped (not renamed), others get _cc suffix

// AG native default tools — kept as decoys with neutral description/properties
// These names must match exactly what AG sends in the real request log

// Antigravity chat/stream headers

// Cloud Code Assist API endpoints differ by client ecosystem.

// Real Antigravity IDE doesn't send X-Goog-Api-Client/Client-Metadata on loadCodeAssist/onboardUser —
// Google's backend fingerprints those and silently refuses to provision a cloudaicompanionProject.

// System prompts
export const CLAUDE_SYSTEM_PROMPT = "You are Claude Code, Anthropic's official CLI for Claude.";
// Rewrite rules applied to Antigravity system prompts: competing-client branding
// makes the backend flag the request and answer 429 Quota Exhausted.

// Derive từ registry oauth.refreshLeadMs
export const REFRESH_LEAD_MS = Object.fromEntries(
  Object.entries(PROVIDER_OAUTH).filter(([, o]) => o.refreshLeadMs).map(([id, o]) => [id, o.refreshLeadMs])
);

// OAuth endpoints
export const OAUTH_ENDPOINTS = {
  google:    { token: "https://oauth2.googleapis.com/token", auth: "https://accounts.google.com/o/oauth2/auth" },

};

// Kimi Code OAuth / API headers (CLIProxyAPI internal/auth/kimi commonHeaders parity).
// deviceId must stay stable per connection for the whole OAuth session.
