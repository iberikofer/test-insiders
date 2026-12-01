export function maskHeaderValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) {
    return "****";
  }
  return `****${trimmed.slice(-4)}`;
}

export function parseHeadersJson(headersJson: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(headersJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function maskHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const masked: Record<string, string> = {};
  for (const [key, val] of Object.entries(headers)) {
    masked[key] = maskHeaderValue(val);
  }
  return masked;
}

