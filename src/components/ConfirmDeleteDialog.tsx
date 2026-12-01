"use client";

import { useEffect, useId, useRef } from "react";

interface ConfirmDeleteDialogProps {
  open: boolean;
  monitorName: string;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteDialog({
  open,
  monitorName,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onCancel();
    };

    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onCancel]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-[min(92vw,28rem)] rounded-xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
    >
      <h1 id={titleId} className="text-lg font-semibold text-slate-100">
        Delete monitor?
      </h1>
      <p className="mt-2 text-sm text-slate-300">
        This will permanently remove <strong>{monitorName}</strong> along with all
        saved baseline versions and drift check history.
      </p>
      <div className="mt-5 flex items-center justify-end gap-3">
        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          className="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={onConfirm}
          className="min-h-10 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
        >
          {deleting ? "Deleting..." : "Delete Monitor"}
        </button>
      </div>
    </dialog>
  );
}

