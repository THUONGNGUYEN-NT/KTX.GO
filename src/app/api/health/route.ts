import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Endpoint kiểm tra sức khỏe hệ thống & độ trễ Supabase khi trực kỹ thuật giờ cao điểm Go-Live.
 */
export async function GET() {
  const startedAt = Date.now();
  try {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from("hotspots")
      .select("id", { count: "exact", head: true });

    const latencyMs = Date.now() - startedAt;

    if (error) {
      return NextResponse.json(
        { ok: false, status: "degraded", latencyMs, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: "healthy",
      latencyMs,
      hotspotsCount: count ?? 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        status: "down",
        latencyMs: Date.now() - startedAt,
        error: (err as Error).message,
      },
      { status: 500 }
    );
  }
}
