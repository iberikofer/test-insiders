import { NextResponse } from "next/server";

type DemoVersion = "v1" | "v2" | "v3";

const globalForDemo = globalThis as unknown as {
  demoTargetVersion?: DemoVersion;
};

function getActiveDemoVersion(): DemoVersion {
  return globalForDemo.demoTargetVersion ?? "v1";
}

function getDemoPayload(version: DemoVersion) {
  switch (version) {
    case "v1":
      return {
        apiVersion: "1.0",
        user: {
          id: 42,
          name: "Olena Kovalenko",
          email: "olena@example.com",
          isActive: true,
        },
        roles: ["admin", "editor"],
        orders: [
          { orderId: "ord-101", total: 120.5, currency: "USD" },
          { orderId: "ord-102", total: 49.0, currency: "USD" },
        ],
      };
    case "v2":
      // Breaking + non-breaking drift:
      // - user.id changed from number -> string (BREAKING)
      // - user.email removed and replaced by contactEmail (BREAKING + NON_BREAKING)
      // - orders[].total became null on an item (BREAKING)
      return {
        apiVersion: "2.0",
        user: {
          id: "42",
          name: "Olena Kovalenko",
          contactEmail: "olena@example.com",
          isActive: true,
        },
        roles: ["admin", "editor"],
        orders: [{ orderId: "ord-101", total: null, currency: "USD" }],
      };
    case "v3":
      // Warning + non-breaking drift:
      // - roles became empty [] (WARNING: EMPTY_ARRAY)
      // - added featureTier field (NON_BREAKING)
      return {
        apiVersion: "1.1",
        user: {
          id: 42,
          name: "Olena Kovalenko",
          email: "olena@example.com",
          isActive: true,
          featureTier: "pro",
        },
        roles: [],
        orders: [{ orderId: "ord-101", total: 120.5, currency: "USD" }],
      };
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const queryVersion = searchParams.get("version");

  if (queryVersion === "v1" || queryVersion === "v2" || queryVersion === "v3") {
    return NextResponse.json(getDemoPayload(queryVersion));
  }

  if (queryVersion !== null) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Demo version must be v1, v2, or v3",
        },
      },
      { status: 400 },
    );
  }

  return NextResponse.json(getDemoPayload(getActiveDemoVersion()));
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as { version?: unknown };
    if (body.version === "v1" || body.version === "v2" || body.version === "v3") {
      globalForDemo.demoTargetVersion = body.version;
      return NextResponse.json({ version: body.version });
    }
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Demo version must be v1, v2, or v3",
        },
      },
      { status: 400 },
    );
  } catch {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid JSON body" } },
      { status: 400 },
    );
  }
}

