import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { runDriftCheck } from "@/services/check-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const checkRun = await runDriftCheck(id);
    return NextResponse.json({ checkRun }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

