import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center">
      <h1 className="text-xl font-bold text-slate-100">Monitor Not Found</h1>
      <p className="mt-2 text-sm text-slate-400">
        The requested monitor or page does not exist or was deleted.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex min-h-10 items-center rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}

