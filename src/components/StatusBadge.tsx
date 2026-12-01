interface StatusBadgeProps {
  status: string;
}

const STATUS_META: Record<
  string,
  { label: string; symbol: string; classes: string }
> = {
  MATCH: {
    label: "Match",
    symbol: "OK",
    classes: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  BASELINE_READY: {
    label: "Baseline Ready",
    symbol: "RDY",
    classes: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  NO_BASELINE: {
    label: "No Baseline",
    symbol: "--",
    classes: "border-slate-600 bg-slate-800 text-slate-300",
  },
  NON_BREAKING_DRIFT: {
    label: "Non-Breaking",
    symbol: "ADD",
    classes: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  NON_BREAKING: {
    label: "Non-Breaking",
    symbol: "ADD",
    classes: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  WARNING: {
    label: "Warning",
    symbol: "WRN",
    classes: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  BREAKING_DRIFT: {
    label: "Breaking Drift",
    symbol: "BRK",
    classes: "border-rose-500/50 bg-rose-500/15 text-rose-300",
  },
  BREAKING: {
    label: "Breaking",
    symbol: "BRK",
    classes: "border-rose-500/50 bg-rose-500/15 text-rose-300",
  },
  ERROR: {
    label: "Error",
    symbol: "ERR",
    classes: "border-rose-500/50 bg-rose-950/60 text-rose-200",
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const meta = STATUS_META[status] ?? {
    label: status,
    symbol: "?",
    classes: "border-slate-600 bg-slate-800 text-slate-300",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${meta.classes}`}
    >
      <span aria-hidden="true" className="font-mono text-[10px] opacity-80">
        [{meta.symbol}]
      </span>
      <span>{meta.label}</span>
    </span>
  );
}

