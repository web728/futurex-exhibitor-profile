import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness/readiness probe. Reveals no configuration or data. */
export async function GET() {
  try {
    await connectDb();
    await mongoose.connection.db?.admin().ping();
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
