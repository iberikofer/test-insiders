import type { PrismaClient } from "@prisma/client";
import { deriveCheckStatus, diffSchemas } from "@/domain/schema-diff";
import { inferSchema } from "@/domain/schema-infer";
import type { SchemaNode } from "@/domain/types";
import {
  ConflictError,
  NotFoundError,
  TargetFetchError,
  ValidationError,
} from "@/lib/errors";
import { logEvent } from "@/lib/logger";
import { parseHeadersJson } from "@/lib/mask";
import { prisma } from "@/lib/prisma";
import { safeFetchJson } from "@/lib/safe-fetch";
import { promoteBaselineSchema } from "@/lib/validation";
import type { BaselineDto, CheckRunDto } from "./monitor-service";

export interface ServiceDeps {
  db?: PrismaClient;
  fetchImpl?: typeof fetch;
}

export async function captureBaseline(
  monitorId: string,
  deps: ServiceDeps = {},
): Promise<BaselineDto> {
  const db = deps.db ?? prisma;
  const monitor = await db.monitor.findUnique({ where: { id: monitorId } });
  if (!monitor) {
    throw new NotFoundError(`Monitor "${monitorId}" not found`);
  }

  const fetchResult = await safeFetchJson({
    url: monitor.url,
    method: monitor.method === "POST" ? "POST" : "GET",
    headers: parseHeadersJson(monitor.headersJson),
    requestBody: monitor.requestBody,
    fetchImpl: deps.fetchImpl,
  });

  if (!fetchResult.ok) {
    logEvent("error", "baseline_capture_failed", {
      monitorId,
      httpStatus: fetchResult.httpStatus,
      durationMs: fetchResult.durationMs,
      error: fetchResult.errorMessage,
    });
    throw new TargetFetchError(fetchResult.errorMessage);
  }

  const schema = inferSchema(fetchResult.payload);
  const schemaJson = JSON.stringify(schema);

  const baseline = await db.$transaction(async (tx) => {
    const latest = await tx.schemaBaseline.findFirst({
      where: { monitorId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    const created = await tx.schemaBaseline.create({
      data: {
        monitorId,
        version: nextVersion,
        schemaJson,
      },
    });

    await tx.monitor.update({
      where: { id: monitorId },
      data: { activeBaselineId: created.id },
    });

    return created;
  });

  logEvent("info", "baseline_captured", {
    monitorId,
    baselineId: baseline.id,
    version: baseline.version,
    durationMs: fetchResult.durationMs,
  });

  return {
    id: baseline.id,
    monitorId: baseline.monitorId,
    version: baseline.version,
    schema,
    createdAt: baseline.createdAt.toISOString(),
  };
}

export async function runDriftCheck(
  monitorId: string,
  deps: ServiceDeps = {},
): Promise<CheckRunDto> {
  const db = deps.db ?? prisma;
  const monitor = await db.monitor.findUnique({ where: { id: monitorId } });
  if (!monitor) {
    throw new NotFoundError(`Monitor "${monitorId}" not found`);
  }

  if (!monitor.activeBaselineId) {
    throw new ValidationError(
      "Monitor has no active baseline. Capture a baseline first.",
    );
  }

  const baseline = await db.schemaBaseline.findUnique({
    where: { id: monitor.activeBaselineId },
  });
  if (!baseline) {
    throw new NotFoundError("Active baseline record could not be found");
  }

  const fetchResult = await safeFetchJson({
    url: monitor.url,
    method: monitor.method === "POST" ? "POST" : "GET",
    headers: parseHeadersJson(monitor.headersJson),
    requestBody: monitor.requestBody,
    fetchImpl: deps.fetchImpl,
  });

  if (!fetchResult.ok) {
    const failedRun = await db.checkRun.create({
      data: {
        monitorId,
        baselineId: baseline.id,
        status: "ERROR",
        httpStatus: fetchResult.httpStatus,
        durationMs: fetchResult.durationMs,
        errorMessage: fetchResult.errorMessage,
        inferredSchemaJson: null,
      },
      include: { driftItems: true },
    });

    logEvent("error", "drift_check_error", {
      monitorId,
      checkRunId: failedRun.id,
      durationMs: fetchResult.durationMs,
      httpStatus: fetchResult.httpStatus,
      error: fetchResult.errorMessage,
    });

    return {
      id: failedRun.id,
      monitorId: failedRun.monitorId,
      baselineId: failedRun.baselineId,
      baselineVersion: baseline.version,
      status: failedRun.status,
      httpStatus: failedRun.httpStatus,
      durationMs: failedRun.durationMs,
      errorMessage: failedRun.errorMessage,
      inferredSchema: null,
      checkedAt: failedRun.checkedAt.toISOString(),
      driftItems: [],
    };
  }

  const baselineSchema = JSON.parse(baseline.schemaJson) as SchemaNode;
  const currentSchema = inferSchema(fetchResult.payload);
  const diffs = diffSchemas(baselineSchema, currentSchema);
  const status = deriveCheckStatus(diffs);

  const checkRun = await db.checkRun.create({
    data: {
      monitorId,
      baselineId: baseline.id,
      status,
      httpStatus: fetchResult.httpStatus,
      durationMs: fetchResult.durationMs,
      errorMessage: null,
      inferredSchemaJson: JSON.stringify(currentSchema),
      driftItems: {
        create: diffs.map((diff) => ({
          path: diff.path,
          changeType: diff.changeType,
          severity: diff.severity,
          expectedType: diff.expectedType,
          actualType: diff.actualType,
          message: diff.message,
        })),
      },
    },
    include: { driftItems: true },
  });

  logEvent("info", "drift_check_completed", {
    monitorId,
    checkRunId: checkRun.id,
    status: checkRun.status,
    durationMs: fetchResult.durationMs,
    driftCount: checkRun.driftItems.length,
  });

  return {
    id: checkRun.id,
    monitorId: checkRun.monitorId,
    baselineId: checkRun.baselineId,
    baselineVersion: baseline.version,
    status: checkRun.status,
    httpStatus: checkRun.httpStatus,
    durationMs: checkRun.durationMs,
    errorMessage: checkRun.errorMessage,
    inferredSchema: currentSchema,
    checkedAt: checkRun.checkedAt.toISOString(),
    driftItems: checkRun.driftItems.map((item) => ({
      id: item.id,
      path: item.path,
      changeType: item.changeType,
      severity: item.severity,
      expectedType: item.expectedType,
      actualType: item.actualType,
      message: item.message,
    })),
  };
}

export async function promoteBaseline(
  monitorId: string,
  rawInput: unknown,
  deps: ServiceDeps = {},
): Promise<BaselineDto> {
  const db = deps.db ?? prisma;
  const input = promoteBaselineSchema.parse(rawInput);

  const baseline = await db.$transaction(async (tx) => {
    const monitor = await tx.monitor.findUnique({ where: { id: monitorId } });
    if (!monitor) {
      throw new NotFoundError(`Monitor "${monitorId}" not found`);
    }

    const checkRun = await tx.checkRun.findUnique({
      where: { id: input.checkRunId },
    });
    if (!checkRun || checkRun.monitorId !== monitorId) {
      throw new NotFoundError(
        `CheckRun "${input.checkRunId}" not found for monitor "${monitorId}"`,
      );
    }

    if (!checkRun.inferredSchemaJson || checkRun.status === "ERROR") {
      throw new ConflictError(
        "Cannot promote a failed check run without an inferred schema.",
      );
    }

    const latest = await tx.schemaBaseline.findFirst({
      where: { monitorId },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const nextVersion = (latest?.version ?? 0) + 1;

    const created = await tx.schemaBaseline.create({
      data: {
        monitorId,
        version: nextVersion,
        schemaJson: checkRun.inferredSchemaJson,
      },
    });

    await tx.monitor.update({
      where: { id: monitorId },
      data: { activeBaselineId: created.id },
    });

    return created;
  });

  logEvent("info", "baseline_promoted", {
    monitorId,
    baselineId: baseline.id,
    version: baseline.version,
    checkRunId: input.checkRunId,
  });

  return {
    id: baseline.id,
    monitorId: baseline.monitorId,
    version: baseline.version,
    schema: JSON.parse(baseline.schemaJson) as SchemaNode,
    createdAt: baseline.createdAt.toISOString(),
  };
}

