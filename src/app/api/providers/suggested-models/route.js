import { NextResponse } from "next/server";
import { FILTERS } from "./filters.js";

// Hosts from the dashboard's registry modelsFetcher URLs, scoped to each filter.
const ALLOWED_HOSTS = {
  "openrouter-free": ["openrouter.ai"],
  "opencode-free": ["opencode.ai"],
  "opencode-go": ["opencode.ai"],
  "mimo-free": ["models.dev"],
  "minimax-code": ["agent.minimax.cn", "agent.minimax.io"],
  "airforce-free": ["api.airforce"],
  "nous-free": ["inference-api.nousresearch.com"],
};

export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  const type = searchParams.get("type");

  if (!url || !type) {
    return NextResponse.json({ error: "Missing url or type" }, { status: 400 });
  }

  const filter = FILTERS[type];
  if (!Object.hasOwn(ALLOWED_HOSTS, type) || !filter) {
    return NextResponse.json({ error: "Unknown filter type" }, { status: 400 });
  }

  try {
    const target = new URL(url);
    if (target.protocol !== "https:" || !ALLOWED_HOSTS[type].includes(target.hostname) ||
        target.username || target.password || target.port) {
      return NextResponse.json({ error: "Invalid catalog URL" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid catalog URL" }, { status: 400 });
  }

  try {
    const res = await fetch(url, { redirect: "error" });
    if (!res.ok) {
      return NextResponse.json({ data: [] });
    }
    const json = await res.json();
    const raw = json.data ?? json.models ?? json;
    // Object-shaped catalogs (minimax-code's {providers:[…]}) ride in as a
    // single-element array so every filter keeps an array input contract.
    const data = filter(Array.isArray(raw) ? raw : typeof raw === "object" && raw !== null ? [raw] : []);
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ data: [] });
  }
}
