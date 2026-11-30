
import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectDb } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = {
    "Cache-Control":
      "private, no-store, max-age=0",
  };

  try {
    await connectDb();

    const db = mongoose.connection.db;

    if (
      mongoose.connection.readyState !== 1 ||
      !db
    ) {
      throw new Error(
        "DatabaseConnectionUnavailable",
      );
    }

    await db.admin().ping();

    return NextResponse.json(
      {
        status: "ok",
      },
      {
        status: 200,
        headers,
      },
    );
  } catch (error) {
    console.error(
      "[health] Database readiness failed",
      {
        errorType:
          error instanceof Error
            ? error.name
            : "UnknownError",
      },
    );

    return NextResponse.json(
      {
        status: "unavailable",
      },
      {
        status: 503,
        headers,
      },
    );
  }
}
