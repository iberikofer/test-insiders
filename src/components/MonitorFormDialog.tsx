"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface MonitorFormInitialValues {
  id?: string;
  name: string;
  url: string;
  method: "GET" | "POST";
  headersText: string;
  requestBody: string;
}

interface MonitorFormDialogProps {
  open: boolean;
  mode: "create" | "edit";
  initialValues?: MonitorFormInitialValues;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function parseHeadersLines(raw: string): {
  headers: Record<string, string>;
  error: string | null;
} {
  const headers: Record<string, string> = {};
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) {
      return {
        headers: {},
        error: `Invalid header line "${line}". Use "Key: Value" format.`,
      };
    }
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (!key) {
      return {
        headers: {},
        error: `Header name cannot be empty in "${line}".`,
      };
    }
    headers[key] = val;
  }

  return { headers, error: null };
}

export function MonitorFormDialog({
  open,
  mode,
  initialValues,
  onClose,
  onSaved,
}: MonitorFormDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const bodyInputRef = useRef<HTMLTextAreaElement>(null);

  const titleId = useId();
  const nameId = useId();
  const urlId = useId();
  const headersId = useId();
  const bodyId = useId();
  const nameErrorId = useId();
  const urlErrorId = useId();
  const headersErrorId = useId();
  const bodyErrorId = useId();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [method, setMethod] = useState<"GET" | "POST">("GET");
  const [headersText, setHeadersText] = useState("");
  const [requestBody, setRequestBody] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    url?: string;
    headers?: string;
    requestBody?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setName(initialValues?.name ?? "");
      setUrl(initialValues?.url ?? "");
      setMethod(initialValues?.method ?? "GET");
      setHeadersText(initialValues?.headersText ?? "");
      setRequestBody(initialValues?.requestBody ?? "");
      setFieldErrors({});
      setSubmitError(null);

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialValues]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  function validateField(
    field: "name" | "url" | "headers" | "requestBody",
    value: string,
  ): string | undefined {
    if (field === "name") {
      if (!value.trim()) return "Monitor name is required.";
      if (value.trim().length > 100) return "Name must be 100 characters or fewer.";
    }
    if (field === "url") {
      if (!value.trim()) return "Target URL is required.";
      try {
        const parsed = new URL(value.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          return "URL must start with http:// or https://.";
        }
      } catch {
        return "Enter a valid URL (e.g., https://api.example.com/users).";
      }
    }
    if (field === "headers" && value.trim()) {
      const parsed = parseHeadersLines(value);
      if (parsed.error) return parsed.error;
    }
    if (field === "requestBody" && method === "POST" && value.trim()) {
      try {
        JSON.parse(value);
      } catch {
        return "Request body must be valid JSON.";
      }
    }
    return undefined;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);

    const nextErrors = {
      name: validateField("name", name),
      url: validateField("url", url),
      headers: validateField("headers", headersText),
      requestBody: validateField("requestBody", requestBody),
    };

    setFieldErrors(nextErrors);

    if (nextErrors.name) {
      nameInputRef.current?.focus();
      return;
    }
    if (nextErrors.url) {
      urlInputRef.current?.focus();
      return;
    }
    if (nextErrors.requestBody) {
      bodyInputRef.current?.focus();
      return;
    }
    if (nextErrors.headers) {
      return;
    }

    const parsedHeaders = parseHeadersLines(headersText);
    const payload: Record<string, unknown> = {
      name: name.trim(),
      url: url.trim(),
      method,
      requestBody: method === "POST" && requestBody.trim() ? requestBody.trim() : null,
    };

    // In edit mode, only replace headers if the user actually entered lines
    if (mode === "create" || headersText.trim().length > 0) {
      payload.headers = parsedHeaders.headers;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "create"
          ? "/api/monitors"
          : `/api/monitors/${initialValues?.id}`;
      const res = await fetch(endpoint, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        error?: { message?: string };
      };

      if (!res.ok) {
        setSubmitError(data.error?.message ?? "Failed to save monitor.");
        return;
      }

      onSaved(
        mode === "create"
          ? `Monitor "${name.trim()}" created.`
          : `Monitor "${name.trim()}" updated.`,
      );
      dialogRef.current?.close();
    } catch {
      setSubmitError("Network error while saving monitor.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-[min(92vw,34rem)] rounded-xl border border-slate-700 bg-slate-900 p-0 text-slate-100 shadow-2xl"
    >
      <div className="border-b border-slate-800 px-5 py-4">
        <h1 id={titleId} className="text-lg font-semibold text-slate-100">
          {mode === "create" ? "New API Monitor" : "Edit API Monitor"}
        </h1>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 px-5 py-4">
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-200"
          >
            {submitError}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className="text-sm font-medium text-slate-200">
            Monitor Name <span aria-hidden="true" className="text-rose-400">*</span>
          </label>
          <input
            ref={nameInputRef}
            id={nameId}
            name="name"
            type="text"
            required
            autoFocus
            maxLength={100}
            value={name}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? nameErrorId : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
            onBlur={(e) => {
              const err = validateField("name", e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: err }));
            }}
            placeholder="e.g. Users Profile API"
            className="app-input min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500"
          />
          {fieldErrors.name && (
            <p id={nameErrorId} className="text-xs text-rose-300">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={urlId} className="text-sm font-medium text-slate-200">
            Target URL <span aria-hidden="true" className="text-rose-400">*</span>
          </label>
          <input
            ref={urlInputRef}
            id={urlId}
            name="url"
            type="url"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={url}
            aria-invalid={Boolean(fieldErrors.url)}
            aria-describedby={fieldErrors.url ? urlErrorId : undefined}
            onChange={(e) => {
              setUrl(e.target.value);
              if (fieldErrors.url) {
                setFieldErrors((prev) => ({ ...prev, url: undefined }));
              }
            }}
            onBlur={(e) => {
              const err = validateField("url", e.target.value);
              setFieldErrors((prev) => ({ ...prev, url: err }));
            }}
            placeholder="https://api.example.com/v1/users"
            className="app-input min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500"
          />
          {fieldErrors.url && (
            <p id={urlErrorId} className="text-xs text-rose-300">
              {fieldErrors.url}
            </p>
          )}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-slate-200">HTTP Method</legend>
          <div className="flex gap-4">
            {(["GET", "POST"] as const).map((opt) => (
              <label
                key={opt}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-200"
              >
                <input
                  type="radio"
                  name="method"
                  value={opt}
                  checked={method === opt}
                  onChange={() => setMethod(opt)}
                  className="accent-sky-400"
                />
                <span className="font-mono">{opt}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={headersId} className="text-sm font-medium text-slate-200">
            Custom Request Headers (Optional)
          </label>
          <span className="text-xs text-slate-400">
            One header per line: <code>Authorization: Bearer ...</code>
            {mode === "edit" ? " (Leave empty to keep existing headers.)" : ""}
          </span>
          <textarea
            id={headersId}
            name="headers"
            rows={2}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={headersText}
            aria-invalid={Boolean(fieldErrors.headers)}
            aria-describedby={fieldErrors.headers ? headersErrorId : undefined}
            onChange={(e) => {
              setHeadersText(e.target.value);
              if (fieldErrors.headers) {
                setFieldErrors((prev) => ({ ...prev, headers: undefined }));
              }
            }}
            onBlur={(e) => {
              const err = validateField("headers", e.target.value);
              setFieldErrors((prev) => ({ ...prev, headers: err }));
            }}
            placeholder="x-api-key: your-secret-key"
            className="app-input rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-500"
          />
          {fieldErrors.headers && (
            <p id={headersErrorId} className="text-xs text-rose-300">
              {fieldErrors.headers}
            </p>
          )}
        </div>

        {method === "POST" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={bodyId} className="text-sm font-medium text-slate-200">
              JSON Request Body (Optional)
            </label>
            <textarea
              ref={bodyInputRef}
              id={bodyId}
              name="requestBody"
              rows={3}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={requestBody}
              aria-invalid={Boolean(fieldErrors.requestBody)}
              aria-describedby={fieldErrors.requestBody ? bodyErrorId : undefined}
              onChange={(e) => {
                setRequestBody(e.target.value);
                if (fieldErrors.requestBody) {
                  setFieldErrors((prev) => ({ ...prev, requestBody: undefined }));
                }
              }}
              onBlur={(e) => {
                const err = validateField("requestBody", e.target.value);
                setFieldErrors((prev) => ({ ...prev, requestBody: err }));
              }}
              placeholder='{"filter": "active"}'
              className="app-input rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-500"
            />
            {fieldErrors.requestBody && (
              <p id={bodyErrorId} className="text-xs text-rose-300">
                {fieldErrors.requestBody}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-10 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
          >
            {submitting
              ? "Saving..."
              : mode === "create"
                ? "Create Monitor"
                : "Save Changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

