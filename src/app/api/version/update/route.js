import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ error: "Self-update disabled" }, { status: 403 });
}
