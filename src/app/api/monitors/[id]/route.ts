import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import {
  deleteMonitor,
  getMonitorDetail,
  updateMonitor,
} from "@/services/monitor-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const monitor = await getMonitorDetail(id);
    return NextResponse.json(
      { monitor },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body: unknown = await request.json();
    const monitor = await updateMonitor(id, body);
    return NextResponse.json({ monitor });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    await deleteMonitor(id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}

