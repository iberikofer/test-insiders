import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { promoteBaseline } from "@/services/check-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body: unknown = await request.json();
    const baseline = await promoteBaseline(id, body);
    return NextResponse.json({ baseline }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

