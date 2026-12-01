import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { captureBaseline } from "@/services/check-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const baseline = await captureBaseline(id);
    return NextResponse.json({ baseline }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

