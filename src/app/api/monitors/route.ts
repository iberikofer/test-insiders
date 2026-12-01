import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { createMonitor, listMonitors } from "@/services/monitor-service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const monitors = await listMonitors();
    return NextResponse.json(
      { monitors },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body: unknown = await request.json();
    const monitor = await createMonitor(body);
    return NextResponse.json({ monitor }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

