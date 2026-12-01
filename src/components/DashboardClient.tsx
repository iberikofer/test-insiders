"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { formatUtcDateTime } from "@/lib/format-date";
import type { MonitorSummaryDto } from "@/services/monitor-service";
import { MonitorFormDialog } from "./MonitorFormDialog";
import { StatusBadge } from "./StatusBadge";

interface DashboardClientProps {
  initialMonitors: MonitorSummaryDto[];
  initialDemoVersion: "v1" | "v2" | "v3";
}

export function DashboardClient({
  initialMonitors,
  initialDemoVersion,
}: DashboardClientProps) {
  const router = useRouter();
  const [monitors, setMonitors] = useState<MonitorSummaryDto[]>(initialMonitors);
  const [demoVersion, setDemoVersion] = useState<"v1" | "v2" | "v3">(
    initialDemoVersion,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const tableCaptionId = useId();

  useEffect(() => {
    setMonitors(initialMonitors);
  }, [initialMonitors]);

  async function refreshMonitors() {
    const res = await fetch("/api/monitors", { cache: "no-store" });
    if (!res.ok) {
      setErrorMessage("Failed to refresh monitors list.");
      return;
    }
    const data = (await res.json()) as { monitors: MonitorSummaryDto[] };
    setMonitors(data.monitors);
    router.refresh();
  }

  async function handleDemoVersionSwitch(version: "v1" | "v2" | "v3") {
    setErrorMessage(null);
    const res = await fetch("/api/demo-target", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    });
    if (res.ok) {
      setDemoVersion(version);
      setStatusMessage(`Built-in demo target switched to ${version}.`);
    } else {
      setErrorMessage("Failed to update demo target version.");
    }
  }

  async function handleCreateDemoMonitor() {
    setCreatingDemo(true);
    setErrorMessage(null);
    try {
      // Ensure the built-in demo target starts at v1 before capturing the initial baseline
      const resetRes = await fetch("/api/demo-target", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: "v1" }),
      });
      if (!resetRes.ok) {
        setErrorMessage("Failed to reset demo target to v1.");
        return;
      }
      setDemoVersion("v1");

      const origin = window.location.origin;
      const createRes = await fetch("/api/monitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Demo Users & Orders API",
          url: `${origin}/api/demo-target`,
          method: "GET",
        }),
      });
      const createData = (await createRes.json()) as {
        monitor?: MonitorSummaryDto;
        error?: { message?: string };
      };
      if (!createRes.ok || !createData.monitor) {
        setErrorMessage(createData.error?.message ?? "Failed to create demo monitor.");
        return;
      }

      // Optimistically show the newly created monitor even if baseline capture fails
      setMonitors((prev) => [createData.monitor!, ...prev]);

      try {
        const baselineRes = await fetch(
          `/api/monitors/${createData.monitor.id}/baseline`,
          { method: "POST" },
        );
        if (!baselineRes.ok) {
          setErrorMessage("Created monitor, but failed to capture initial baseline.");
        } else {
          setStatusMessage(
            'Demo monitor created and Baseline v1 captured. Switch Demo Target to v2 and click "Run Check" to observe breaking drift.',
          );
        }
      } finally {
        await refreshMonitors();
      }
    } catch {
      setErrorMessage("Network error while creating demo monitor.");
    } finally {
      setCreatingDemo(false);
    }
  }

  async function handleQuickAction(monitor: MonitorSummaryDto) {
    setBusyId(monitor.id);
    setErrorMessage(null);
    try {
      const endpoint = monitor.activeBaselineId
        ? `/api/monitors/${monitor.id}/check`
        : `/api/monitors/${monitor.id}/baseline`;

      const res = await fetch(endpoint, { method: "POST" });
      const data = (await res.json()) as {
        checkRun?: { status: string };
        baseline?: { version: number };
        error?: { message?: string };
      };

      if (!res.ok) {
        setErrorMessage(data.error?.message ?? "Action failed.");
        return;
      }

      if (data.baseline) {
        setStatusMessage(
          `Baseline v${data.baseline.version} captured for "${monitor.name}".`,
        );
      } else if (data.checkRun) {
        setStatusMessage(
          `Check completed for "${monitor.name}" with status ${data.checkRun.status}.`,
        );
      }
      await refreshMonitors();
    } catch {
      setErrorMessage("Network error while executing monitor action.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            API Monitors
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Capture JSON response baselines and detect breaking contract drift before clients fail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={creatingDemo}
            onClick={handleCreateDemoMonitor}
            className="min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
          >
            {creatingDemo ? "Setting up demo..." : "Create Demo Monitor"}
          </button>
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="min-h-10 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            + New Monitor
          </button>
        </div>
      </div>

      {/* Built-in demo target switcher for instant local walkthrough */}
      <section
        aria-label="Built-in demo target controls"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3"
      >
        <div className="text-sm">
          <span className="font-medium text-slate-200">Built-in Demo Target:</span>{" "}
          <code className="rounded bg-slate-950 px-1.5 py-0.5 text-xs text-sky-300">
            /api/demo-target
          </code>
          <span className="ml-2 text-xs text-slate-400">
            (v1 = clean baseline, v2 = breaking + added field, v3 = empty array warning)
          </span>
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Demo payload version">
          {(["v1", "v2", "v3"] as const).map((ver) => (
            <button
              key={ver}
              type="button"
              disabled={creatingDemo}
              aria-pressed={demoVersion === ver}
              onClick={() => handleDemoVersionSwitch(ver)}
              className={`min-h-9 rounded-md border px-3 py-1 text-xs font-mono font-semibold transition disabled:opacity-50 ${
                demoVersion === ver
                  ? "border-sky-400 bg-sky-500/20 text-sky-200"
                  : "border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200"
              }`}
            >
              {ver}
            </button>
          ))}
        </div>
      </section>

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

      {monitors.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-slate-200">
            No API monitors yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
            Add your own JSON REST endpoint or click &ldquo;Create Demo Monitor&rdquo; to
            capture a baseline and simulate contract drift locally.
          </p>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="table-wrapper rounded-xl border border-slate-800 bg-slate-900/50"
        >
          <table className="monitors-table text-left text-sm">
            <caption id={tableCaptionId} className="sr-only">
              Registered API monitors and latest drift status
            </caption>
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th scope="col" className="px-4 py-3 font-medium">
                  Monitor
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Endpoint
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Baseline
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Last Checked
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {monitors.map((monitor) => (
                <tr key={monitor.id} className="hover:bg-slate-800/30">
                  <th scope="row" className="px-4 py-3.5 font-medium text-slate-100">
                    <Link
                      href={`/monitors/${monitor.id}`}
                      className="text-sky-300 hover:underline"
                    >
                      {monitor.name}
                    </Link>
                  </th>
                  <td data-label="Endpoint" className="px-4 py-3.5 font-mono text-xs text-slate-300">
                    <span className="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
                      {monitor.method}
                    </span>
                    <span className="break-all">{monitor.url}</span>
                  </td>
                  <td data-label="Baseline" className="px-4 py-3.5 font-mono text-xs text-slate-300">
                    {monitor.activeBaselineVersion
                      ? `v${monitor.activeBaselineVersion}`
                      : "None"}
                  </td>
                  <td data-label="Status" className="px-4 py-3.5">
                    <StatusBadge status={monitor.latestStatus} />
                  </td>
                  <td data-label="Last Checked" className="px-4 py-3.5 text-xs text-slate-400">
                    {formatUtcDateTime(monitor.lastCheckedAt)}
                  </td>
                  <td data-label="Actions" className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === monitor.id}
                        onClick={() => handleQuickAction(monitor)}
                        className="min-h-9 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-60"
                      >
                        {busyId === monitor.id
                          ? "Running..."
                          : monitor.activeBaselineId
                            ? "Run Check"
                            : "Capture Baseline"}
                      </button>
                      <Link
                        href={`/monitors/${monitor.id}`}
                        className="inline-flex min-h-9 items-center rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                      >
                        Details
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <MonitorFormDialog
        open={dialogOpen}
        mode="create"
        onClose={() => setDialogOpen(false)}
        onSaved={(msg) => {
          setStatusMessage(msg);
          void refreshMonitors();
        }}
      />
    </div>
  );
}

