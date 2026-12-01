import { ValidationError } from "./errors";
import { type HostLookupFn, validateTargetUrl } from "./ssrf";

export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 3;

export type SafeFetchResult =
  | {
      ok: true;
      httpStatus: number;
      durationMs: number;
      payload: unknown;
    }
  | {
      ok: false;
      httpStatus: number | null;
      durationMs: number;
      errorMessage: string;
    };

export interface SafeFetchParams {
  url: string;
  method: "GET" | "POST";
  headers?: Record<string, string>;
  requestBody?: string | null;
  timeoutMs?: number;
  maxBytes?: number;
  allowPrivateTargets?: boolean;
  lookup?: HostLookupFn;
  fetchImpl?: typeof fetch;
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error(`Response exceeded ${maxBytes} bytes limit`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(`Response exceeded ${maxBytes} bytes limit`);
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString(
    "utf8",
  );
}

export async function safeFetchJson(
  params: SafeFetchParams,
): Promise<SafeFetchResult> {
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = params.maxBytes ?? MAX_RESPONSE_BYTES;
  const fetchFn = params.fetchImpl ?? fetch;

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const validateOpts = {
    allowPrivateTargets: params.allowPrivateTargets,
    lookup: params.lookup,
  };

  try {
    let currentUrl = (await validateTargetUrl(params.url, validateOpts)).toString();
    let response: Response | null = null;

    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      const requestHeaders: Record<string, string> = {
        Accept: "application/json",
        ...(params.headers ?? {}),
      };

      const init: RequestInit = {
        method: params.method,
        headers: requestHeaders,
        redirect: "manual",
        signal: controller.signal,
      };

      if (params.method === "POST" && params.requestBody) {
        if (!requestHeaders["Content-Type"] && !requestHeaders["content-type"]) {
          requestHeaders["Content-Type"] = "application/json";
        }
        init.body = params.requestBody;
      }

      response = await fetchFn(currentUrl, init);

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (redirectCount === MAX_REDIRECTS) {
          return {
            ok: false,
            httpStatus: response.status,
            durationMs: Date.now() - startedAt,
            errorMessage: `Exceeded maximum redirects (${MAX_REDIRECTS})`,
          };
        }
        const nextUrl = new URL(
          response.headers.get("location")!,
          currentUrl,
        ).toString();
        currentUrl = (await validateTargetUrl(nextUrl, validateOpts)).toString();
        continue;
      }

      break;
    }

    if (!response) {
      return {
        ok: false,
        httpStatus: null,
        durationMs: Date.now() - startedAt,
        errorMessage: "No response received from target URL",
      };
    }

    const durationMs = Date.now() - startedAt;

    if (!response.ok) {
      return {
        ok: false,
        httpStatus: response.status,
        durationMs,
        errorMessage: `Target returned HTTP ${response.status} ${response.statusText || ""}`.trim(),
      };
    }

    const rawText = await readBoundedText(response, maxBytes);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const contentType = response.headers.get("content-type") ?? "unknown";
      return {
        ok: false,
        httpStatus: response.status,
        durationMs,
        errorMessage: `Expected valid JSON response (content-type: ${contentType})`,
      };
    }

    if (parsed === null || typeof parsed !== "object") {
      return {
        ok: false,
        httpStatus: response.status,
        durationMs,
        errorMessage: "Target JSON root must be an object or array",
      };
    }

    return {
      ok: true,
      httpStatus: response.status,
      durationMs,
      payload: parsed,
    };
  } catch (error) {
    if (error instanceof ValidationError) {
      throw error;
    }
    const durationMs = Date.now() - startedAt;
    if (error instanceof Error && error.name === "AbortError") {
      return {
        ok: false,
        httpStatus: null,
        durationMs,
        errorMessage: `Timeout after ${timeoutMs}ms`,
      };
    }
    return {
      ok: false,
      httpStatus: null,
      durationMs,
      errorMessage:
        error instanceof Error ? error.message : "Network request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
