import { NextResponse } from "next/server";
import { reorderCombos } from "@/lib/localDb";

export async function PUT(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!Array.isArray(body?.ids) || !body.ids.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "ids must be an array of strings" }, { status: 400 });
  }
  try {
    await reorderCombos(body.ids);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to reorder combos" }, { status: 500 });
  }
}
