import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@/lib/errors";
import {
  captureBaseline,
  promoteBaseline,
  runDriftCheck,
} from "@/services/check-service";
import {
  createMonitor,
  deleteMonitor,
  getMonitorDetail,
  listMonitors,
} from "@/services/monitor-service";

const tempDbPath = path.join(
  os.tmpdir(),
  `drift-checker-test-${Date.now()}.db`,
);

let testPrisma: PrismaClient;

describe("monitor & drift check integration lifecycle", () => {
  beforeAll(async () => {
    process.env.ALLOW_PRIVATE_NETWORK_TARGETS = "true";
    testPrisma = new PrismaClient({
      datasources: {
        db: { url: `file:${tempDbPath}` },
      },
    });

    const migrationSql = fs.readFileSync(
      path.resolve(
        __dirname,
        "../../prisma/migrations/20261130163746_init/migration.sql",
      ),
      "utf8",
    );

    const statements = migrationSql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);

    await testPrisma.$executeRawUnsafe("PRAGMA foreign_keys = ON");
    for (const stmt of statements) {
      await testPrisma.$executeRawUnsafe(stmt);
    }
  });

  beforeEach(async () => {
    await testPrisma.driftItem.deleteMany();
    await testPrisma.checkRun.deleteMany();
    await testPrisma.schemaBaseline.deleteMany();
    await testPrisma.monitor.deleteMany();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  it("executes full baseline capture -> breaking drift -> promote v2 -> match lifecycle (AC-1, AC-2, AC-7)", async () => {
    const monitor = await createMonitor(
      {
        name: "Users API",
        url: "http://localhost:3000/api/demo-target",
        method: "GET",
        headers: { Authorization: "Bearer my-secret-token-9876" },
      },
      testPrisma,
    );

    // Secrets are masked on read (AC-5)
    expect(monitor.maskedHeaders.Authorization).toBe("****9876");

    // Running check before baseline returns ValidationError
    await expect(
      runDriftCheck(monitor.id, { db: testPrisma }),
    ).rejects.toThrow(ValidationError);

    // Capture Baseline v1 (AC-1)
    const v1Payload = {
      id: 42,
      email: "user@example.com",
      tags: ["ts"],
    };
    const baselineV1 = await captureBaseline(monitor.id, {
      db: testPrisma,
      fetchImpl: async () => Response.json(v1Payload),
    });
    expect(baselineV1.version).toBe(1);

    // Run check with breaking changes (AC-2)
    const v2Payload = {
      id: "42",
      contactEmail: "user@example.com",
      tags: ["ts"],
    };
    const driftRun = await runDriftCheck(monitor.id, {
      db: testPrisma,
      fetchImpl: async () => Response.json(v2Payload),
    });
    expect(driftRun.status).toBe("BREAKING_DRIFT");
    expect(driftRun.driftItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "$.id",
          changeType: "TYPE_CHANGED",
          severity: "BREAKING",
        }),
        expect.objectContaining({
          path: "$.email",
          changeType: "MISSING_FIELD",
          severity: "BREAKING",
        }),
        expect.objectContaining({
          path: "$.contactEmail",
          changeType: "ADDED_FIELD",
          severity: "NON_BREAKING",
        }),
      ]),
    );

    // Promote check to Baseline v2 (AC-7)
    const baselineV2 = await promoteBaseline(
      monitor.id,
      { checkRunId: driftRun.id },
      { db: testPrisma },
    );
    expect(baselineV2.version).toBe(2);

    // Immediate re-check against v2Payload matches
    const matchRun = await runDriftCheck(monitor.id, {
      db: testPrisma,
      fetchImpl: async () => Response.json(v2Payload),
    });
    expect(matchRun.status).toBe("MATCH");
    expect(matchRun.driftItems).toHaveLength(0);

    const detail = await getMonitorDetail(monitor.id, testPrisma);
    expect(detail.baselines).toHaveLength(2);
    expect(detail.activeBaseline?.version).toBe(2);
    expect(detail.checkRuns).toHaveLength(2);
  });

  it("persists ERROR check runs when target fails and prevents promoting ERROR runs (AC-6)", async () => {
    const monitor = await createMonitor(
      {
        name: "Flaky API",
        url: "http://localhost:3000/api/demo-target",
        method: "GET",
      },
      testPrisma,
    );

    await captureBaseline(monitor.id, {
      db: testPrisma,
      fetchImpl: async () => Response.json({ ok: true }),
    });

    const failedRun = await runDriftCheck(monitor.id, {
      db: testPrisma,
      fetchImpl: async () => new Response("Service Unavailable", { status: 503 }),
    });

    expect(failedRun.status).toBe("ERROR");
    expect(failedRun.httpStatus).toBe(503);
    expect(failedRun.errorMessage).toContain("503");

    await expect(
      promoteBaseline(
        monitor.id,
        { checkRunId: failedRun.id },
        { db: testPrisma },
      ),
    ).rejects.toThrow(ConflictError);

    // Delete cascades cleanly
    await deleteMonitor(monitor.id, testPrisma);
    const remaining = await listMonitors(testPrisma);
    expect(remaining).toHaveLength(0);
  });
});

