import dns from "node:dns/promises";
import net from "node:net";
import { ValidationError } from "./errors";

export type HostLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

const defaultLookup: HostLookupFn = async (hostname) =>
  dns.lookup(hostname, { all: true });

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((part) => Number(part));
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

function inCidr4(ipInt: number, base: string, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, or otherwise non-public network range.
 */
export function isPrivateOrLoopbackIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrLoopbackIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const int = ipv4ToInt(ip);
    return (
      inCidr4(int, "0.0.0.0", 8) ||
      inCidr4(int, "10.0.0.0", 8) ||
      inCidr4(int, "100.64.0.0", 10) ||
      inCidr4(int, "127.0.0.0", 8) ||
      inCidr4(int, "169.254.0.0", 16) ||
      inCidr4(int, "172.16.0.0", 12) ||
      inCidr4(int, "192.168.0.0", 16) ||
      inCidr4(int, "224.0.0.0", 4) ||
      inCidr4(int, "240.0.0.0", 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    // Unique local (fc00::/7) and link-local (fe80::/10)
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    if (
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb")
    ) {
      return true;
    }
  }

  return false;
}

export interface ValidateTargetOptions {
  allowPrivateTargets?: boolean;
  lookup?: HostLookupFn;
}

export async function validateTargetUrl(
  rawUrl: string,
  options: ValidateTargetOptions = {},
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ValidationError("Target URL is not a valid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ValidationError("Target URL must use http or https protocol.");
  }

  if (!parsed.hostname) {
    throw new ValidationError("Target URL must include a valid hostname.");
  }

  const allowPrivate =
    options.allowPrivateTargets ??
    process.env.ALLOW_PRIVATE_NETWORK_TARGETS === "true";

  if (allowPrivate) {
    return parsed;
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new ValidationError(
      "Localhost targets are blocked when ALLOW_PRIVATE_NETWORK_TARGETS is disabled.",
    );
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrLoopbackIp(hostname)) {
      throw new ValidationError(
        "Private or loopback IP targets are blocked by SSRF policy.",
      );
    }
    return parsed;
  }

  const lookupFn = options.lookup ?? defaultLookup;
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new ValidationError(`Unable to resolve hostname: ${hostname}`);
  }

  if (!records.length) {
    throw new ValidationError(`Unable to resolve hostname: ${hostname}`);
  }

  for (const record of records) {
    if (isPrivateOrLoopbackIp(record.address)) {
      throw new ValidationError(
        "Target hostname resolves to a private or loopback IP address.",
      );
    }
  }

  return parsed;
}

