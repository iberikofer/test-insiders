import type { PrismaClient } from "@prisma/client";
import type { SchemaNode } from "@/domain/types";
import { NotFoundError } from "@/lib/errors";
import { maskHeaders, parseHeadersJson } from "@/lib/mask";
import { prisma } from "@/lib/prisma";
import { validateTargetUrl } from "@/lib/ssrf";
import { createMonitorSchema, updateMonitorSchema } from "@/lib/validation";

export interface MonitorSummaryDto {
  id: string;
  name: string;
  url: string;
  method: "GET" | "POST";
  maskedHeaders: Record<string, string>;
  hasRequestBody: boolean;
  activeBaselineId: string | null;
  activeBaselineVersion: number | null;
  latestStatus: string;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DriftItemDto {
  id: string;
  path: string;
  changeType: string;
  severity: string;
  expectedType: string;
  actualType: string;
  message: string;
}

export interface CheckRunDto {
  id: string;
  monitorId: string;
  baselineId: string;
  baselineVersion: number;
  status: string;
  httpStatus: number | null;
  durationMs: number;
  errorMessage: string | null;
  inferredSchema: SchemaNode | null;
  checkedAt: string;
  driftItems: DriftItemDto[];
}

export interface BaselineDto {
  id: string;
  monitorId: string;
  version: number;
  schema: SchemaNode;
  createdAt: string;
}

export interface MonitorDetailDto {
  id: string;
  name: string;
  url: string;
  method: "GET" | "POST";
  maskedHeaders: Record<string, string>;
  requestBody: string | null;
  activeBaselineId: string | null;
  activeBaseline: BaselineDto | null;
  baselines: Array<{ id: string; version: number; createdAt: string }>;
  checkRuns: CheckRunDto[];
  createdAt: string;
  updatedAt: string;
}

function serializeMonitorSummary(monitor: {
  id: string;
  name: string;
  url: string;
  method: string;
  headersJson: string;
  requestBody: string | null;
  activeBaselineId: string | null;
  createdAt: Date;
  updatedAt: Date;
  baselines: Array<{ id: string; version: number }>;
  checkRuns: Array<{ status: string; checkedAt: Date }>;
}): MonitorSummaryDto {
  const activeBaseline = monitor.baselines.find(
    (b) => b.id === monitor.activeBaselineId,
  );
  const latestCheck = monitor.checkRuns[0];

  return {
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    method: monitor.method === "POST" ? "POST" : "GET",
    maskedHeaders: maskHeaders(parseHeadersJson(monitor.headersJson)),
    hasRequestBody: Boolean(monitor.requestBody),
    activeBaselineId: monitor.activeBaselineId,
    activeBaselineVersion: activeBaseline?.version ?? null,
    latestStatus:
      latestCheck?.status ??
      (monitor.activeBaselineId ? "BASELINE_READY" : "NO_BASELINE"),
    lastCheckedAt: latestCheck ? latestCheck.checkedAt.toISOString() : null,
    createdAt: monitor.createdAt.toISOString(),
    updatedAt: monitor.updatedAt.toISOString(),
  };
}

export async function listMonitors(
  db: PrismaClient = prisma,
): Promise<MonitorSummaryDto[]> {
  const monitors = await db.monitor.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      baselines: {
        select: { id: true, version: true },
      },
      checkRuns: {
        orderBy: { checkedAt: "desc" },
        take: 1,
        select: { status: true, checkedAt: true },
      },
    },
  });

  return monitors.map(serializeMonitorSummary);
}

export async function getMonitorDetail(
  id: string,
  db: PrismaClient = prisma,
): Promise<MonitorDetailDto> {
  const monitor = await db.monitor.findUnique({
    where: { id },
    include: {
      baselines: {
        orderBy: { version: "desc" },
      },
      checkRuns: {
        orderBy: { checkedAt: "desc" },
        take: 25,
        include: {
          baseline: { select: { version: true } },
          driftItems: true,
        },
      },
    },
  });

  if (!monitor) {
    throw new NotFoundError(`Monitor "${id}" not found`);
  }

  const active = monitor.baselines.find(
    (b) => b.id === monitor.activeBaselineId,
  );

  return {
    id: monitor.id,
    name: monitor.name,
    url: monitor.url,
    method: monitor.method === "POST" ? "POST" : "GET",
    maskedHeaders: maskHeaders(parseHeadersJson(monitor.headersJson)),
    requestBody: monitor.requestBody,
    activeBaselineId: monitor.activeBaselineId,
    activeBaseline: active
      ? {
          id: active.id,
          monitorId: active.monitorId,
          version: active.version,
          schema: JSON.parse(active.schemaJson) as SchemaNode,
          createdAt: active.createdAt.toISOString(),
        }
      : null,
    baselines: monitor.baselines.map((b) => ({
      id: b.id,
      version: b.version,
      createdAt: b.createdAt.toISOString(),
    })),
    checkRuns: monitor.checkRuns.map((run) => ({
      id: run.id,
      monitorId: run.monitorId,
      baselineId: run.baselineId,
      baselineVersion: run.baseline.version,
      status: run.status,
      httpStatus: run.httpStatus,
      durationMs: run.durationMs,
      errorMessage: run.errorMessage,
      inferredSchema: run.inferredSchemaJson
        ? (JSON.parse(run.inferredSchemaJson) as SchemaNode)
        : null,
      checkedAt: run.checkedAt.toISOString(),
      driftItems: run.driftItems.map((item) => ({
        id: item.id,
        path: item.path,
        changeType: item.changeType,
        severity: item.severity,
        expectedType: item.expectedType,
        actualType: item.actualType,
        message: item.message,
      })),
    })),
    createdAt: monitor.createdAt.toISOString(),
    updatedAt: monitor.updatedAt.toISOString(),
  };
}

export async function createMonitor(
  rawInput: unknown,
  db: PrismaClient = prisma,
): Promise<MonitorSummaryDto> {
  const input = createMonitorSchema.parse(rawInput);
  await validateTargetUrl(input.url);

  const created = await db.monitor.create({
    data: {
      name: input.name,
      url: input.url,
      method: input.method,
      headersJson: JSON.stringify(input.headers ?? {}),
      requestBody: input.method === "POST" ? (input.requestBody ?? null) : null,
    },
    include: {
      baselines: { select: { id: true, version: true } },
      checkRuns: {
        orderBy: { checkedAt: "desc" },
        take: 1,
        select: { status: true, checkedAt: true },
      },
    },
  });

  return serializeMonitorSummary(created);
}

export async function updateMonitor(
  id: string,
  rawInput: unknown,
  db: PrismaClient = prisma,
): Promise<MonitorSummaryDto> {
  const input = updateMonitorSchema.parse(rawInput);

  const existing = await db.monitor.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError(`Monitor "${id}" not found`);
  }

  if (input.url) {
    await validateTargetUrl(input.url);
  }

  const nextMethod = input.method ?? (existing.method === "POST" ? "POST" : "GET");
  const nextBody =
    nextMethod === "GET"
      ? null
      : input.requestBody !== undefined
        ? input.requestBody
        : existing.requestBody;

  const updated = await db.monitor.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.method !== undefined ? { method: input.method } : {}),
      ...(input.headers !== undefined
        ? { headersJson: JSON.stringify(input.headers) }
        : {}),
      requestBody: nextBody,
    },
    include: {
      baselines: { select: { id: true, version: true } },
      checkRuns: {
        orderBy: { checkedAt: "desc" },
        take: 1,
        select: { status: true, checkedAt: true },
      },
    },
  });

  return serializeMonitorSummary(updated);
}

export async function deleteMonitor(
  id: string,
  db: PrismaClient = prisma,
): Promise<void> {
  const existing = await db.monitor.findUnique({ where: { id } });
  if (!existing) {
    throw new NotFoundError(`Monitor "${id}" not found`);
  }
  await db.monitor.delete({ where: { id } });
}

