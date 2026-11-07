import { NextResponse } from "next/server";
import { getProviderConnectionById } from "@/models/index.js";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const connection = await getProviderConnectionById(id);

    if (!connection || typeof connection.apiKey !== "string" || !connection.apiKey.trim()) {
      return NextResponse.json({ error: "Connection not found or has no API key" }, { status: 404 });
    }

    return NextResponse.json(
      { apiKey: connection.apiKey },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Error fetching provider key:", error?.message || error);
    return NextResponse.json({ error: "Failed to fetch provider key" }, { status: 500 });
  }
}
