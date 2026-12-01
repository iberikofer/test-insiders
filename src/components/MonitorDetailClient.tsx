"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import type { CheckRunDto, MonitorDetailDto } from "@/services/monitor-service";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
import { MonitorFormDialog } from "./MonitorFormDialog";
import { SchemaTree } from "./SchemaTree";
import { StatusBadge } from "./StatusBadge";

interface MonitorDetailClientProps {
  initialMonitor: MonitorDetailDto;
}

export function MonitorDetailClient({ initialMonitor }: MonitorDetailClientProps) {
  const router = useRouter();
  const [monitor, setMonitor] = useState<MonitorDetailDto>(initialMonitor);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    initialMonitor.checkRuns[0]?.id ?? null,
  );
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedRun: CheckRunDto | undefined =
    monitor.checkRuns.find((run) => run.id === selectedRunId) ??
    monitor.checkRuns[0];

  const matchesActiveBaseline = Boolean(
    selectedRun?.inferredSchema &&
      monitor.activeBaseline &&
      JSON.stringify(selectedRun.inferredSchema) ===
        JSON.stringify(monitor.activeBaseline.schema),
  );

  async function refreshDetail(selectFirstRun = false) {
    const res = await fetch(`/api/monitors/${monitor.id}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { monitor: MonitorDetailDto };
      setMonitor(data.monitor);
      if (selectFirstRun && data.monitor.checkRuns[0]) {
        setSelectedRunId(data.monitor.checkRuns[0].id);
      }
    }
  }

  async function handleCaptureBaseline() {
    setBusyAction("baseline");
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}/baseline`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        baseline?: { version: number };
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMessage(data.error?.message ?? "Failed to capture baseline.");
        return;
      }
      setStatusMessage(`Captured Baseline v${data.baseline?.version}.`);
      await refreshDetail();
    } catch {
      setErrorMessage("Network error while capturing baseline.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunCheck() {
    setBusyAction("check");
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}/check`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        checkRun?: CheckRunDto;
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMessage(data.error?.message ?? "Failed to run drift check.");
        return;
      }
      setStatusMessage(
        `Check run finished with status ${data.checkRun?.status ?? "UNKNOWN"}.`,
      );
      await refreshDetail(true);
    } catch {
      setErrorMessage("Network error while running drift check.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePromote(checkRunId: string) {
    setBusyAction("promote");
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkRunId }),
      });
      const data = (await res.json()) as {
        baseline?: { version: number };
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMessage(data.error?.message ?? "Failed to promote baseline.");
        return;
      }
      setStatusMessage(
        `Promoted check run to active Baseline v${data.baseline?.version}.`,
      );
      await refreshDetail();
    } catch {
      setErrorMessage("Network error while promoting baseline.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    setBusyAction("delete");
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/monitors/${monitor.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorMessage("Failed to delete monitor.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setErrorMessage("Network error while deleting monitor.");
    } finally {
      setBusyAction(null);
    }
  }

  const headerEntries = Object.entries(monitor.maskedHeaders);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center text-sm text-slate-400 hover:text-sky-300"
        >
          &larr; Back to Monitors
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-100">{monitor.name}</h1>
            <StatusBadge
              status={
                monitor.checkRuns[0]?.status ??
                (monitor.activeBaseline ? "BASELINE_READY" : "NO_BASELINE")
              }
            />
          </div>
          <p className="font-mono text-sm text-slate-300 break-all">
            <span className="mr-2 rounded bg-slate-800 px-2 py-0.5 text-xs text-sky-300">
              {monitor.method}
            </span>
            {monitor.url}
          </p>
          {headerEntries.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-400">
              <span>Headers:</span>
              {headerEntries.map(([k, v]) => (
                <code
                  key={k}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300"
                >
                  {k}: {v}
                </code>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleCaptureBaseline}
            className="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-60"
          >
            {busyAction === "baseline"
              ? "Capturing..."
              : monitor.activeBaseline
                ? "Re-capture Baseline"
                : "Capture Baseline"}
          </button>
          <button
            type="button"
            disabled={busyAction !== null || !monitor.activeBaseline}
            onClick={handleRunCheck}
            className="min-h-10 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busyAction === "check" ? "Checking..." : "Run Check"}
          </button>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="min-h-10 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="min-h-10 rounded-lg border border-rose-500/40 px-3 py-2 text-sm font-medium text-rose-300 hover:bg-rose-950/50"
          >
            Delete
          </button>
        </div>
      </div>

      <div aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 px-4 py-2.5 text-sm text-sky-200">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-2.5 text-sm text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left column: Diff Report & Check History */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-100">
            Drift Inspection
          </h2>

          {!selectedRun ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-sm text-slate-400">
              {monitor.activeBaseline
                ? 'Click "Run Check" to compare the live response against the active baseline.'
                : 'Capture an initial baseline first, then click "Run Check".'}
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <StatusBadge status={selectedRun.status} />
                    <span className="text-xs text-slate-400">
                      vs Baseline v{selectedRun.baselineVersion} •{" "}
                      {selectedRun.durationMs} ms
                      {selectedRun.httpStatus
                        ? ` • HTTP ${selectedRun.httpStatus}`
                        : ""}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Checked {formatUtcDateTime(selectedRun.checkedAt)}
                  </p>
                </div>

                {selectedRun.inferredSchema &&
                  selectedRun.status !== "MATCH" &&
                  selectedRun.status !== "ERROR" &&
                  (matchesActiveBaseline ? (
                    <span className="rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-300">
                      Matches active Baseline v{monitor.activeBaseline?.version}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handlePromote(selectedRun.id)}
                      className="min-h-9 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60"
                    >
                      {busyAction === "promote"
                        ? "Promoting..."
                        : "Accept as New Baseline"}
                    </button>
                  ))}
              </div>

              {selectedRun.errorMessage && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-sm text-rose-200">
                  {selectedRun.errorMessage}
                </div>
              )}

              {selectedRun.driftItems.length === 0 && !selectedRun.errorMessage ? (
                <p className="text-sm text-emerald-300">
                  No structural drift detected. Response matches Baseline v
                  {selectedRun.baselineVersion}.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {selectedRun.driftItems.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <code className="text-xs font-semibold text-slate-100">
                          {item.path}
                        </code>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                            {item.changeType}
                          </span>
                          <StatusBadge status={item.severity} />
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-300">{item.message}</p>
                      <p className="mt-1 font-mono text-[11px] text-slate-400">
                        Expected: <span className="text-slate-200">{item.expectedType}</span>{" "}
                        &rarr; Actual:{" "}
                        <span className="text-sky-300">{item.actualType}</span>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <h3 className="text-sm font-semibold text-slate-200">
              Recent Check Runs ({monitor.checkRuns.length})
            </h3>
            {monitor.checkRuns.length === 0 ? (
              <p className="text-xs text-slate-400">No checks recorded yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {monitor.checkRuns.map((run) => {
                  const isSelected = run.id === selectedRun?.id;
                  return (
                    <li key={run.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRunId(run.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition ${
                          isSelected
                            ? "border-sky-500/60 bg-sky-950/30"
                            : "border-slate-800 bg-slate-900/50 hover:bg-slate-800/60"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <StatusBadge status={run.status} />
                          <span className="text-slate-300">
                            vs v{run.baselineVersion} ({run.driftItems.length} diffs)
                          </span>
                        </div>
                        <span className="text-slate-400">
                          {formatUtcTime(run.checkedAt)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right column: Active Baseline Schema */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-100">
              Active Baseline Schema
            </h2>
            {monitor.activeBaseline && (
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-xs text-sky-300">
                v{monitor.activeBaseline.version}
              </span>
            )}
          </div>

          {monitor.activeBaseline ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Captured {formatUtcDateTime(monitor.activeBaseline.createdAt)} •{" "}
                {monitor.baselines.length} total baseline version(s)
              </p>
              <SchemaTree schema={monitor.activeBaseline.schema} />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-sm text-slate-400">
              No active baseline yet. Click &ldquo;Capture Baseline&rdquo; to inspect the
              endpoint and infer its initial JSON contract.
            </div>
          )}
        </section>
      </div>

      <MonitorFormDialog
        open={editOpen}
        mode="edit"
        initialValues={{
          id: monitor.id,
          name: monitor.name,
          url: monitor.url,
          method: monitor.method,
          headersText: "",
          requestBody: monitor.requestBody ?? "",
        }}
        onClose={() => setEditOpen(false)}
        onSaved={(msg) => {
          setStatusMessage(msg);
          void refreshDetail();
        }}
      />

      <ConfirmDeleteDialog
        open={deleteOpen}
        monitorName={monitor.name}
        deleting={busyAction === "delete"}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

