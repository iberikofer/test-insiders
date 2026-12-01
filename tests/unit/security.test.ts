import { describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import { maskHeaders, maskHeaderValue } from "@/lib/mask";
import { safeFetchJson } from "@/lib/safe-fetch";
import { isPrivateOrLoopbackIp, validateTargetUrl } from "@/lib/ssrf";

describe("security helpers", () => {
  it("masks header secrets without exposing raw tokens (AC-5)", () => {
    expect(maskHeaderValue("Bearer supersecret1234")).toBe("****1234");
    expect(maskHeaderValue("short")).toBe("****");
    expect(
      maskHeaders({
        Authorization: "Bearer supersecret1234",
        "x-api-key": "12345",
      }),
    ).toEqual({
      Authorization: "****1234",
      "x-api-key": "****",
    });
  });

  it("identifies private, loopback, and link-local IP ranges", () => {
    expect(isPrivateOrLoopbackIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrLoopbackIp("10.0.1.25")).toBe(true);
    expect(isPrivateOrLoopbackIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrLoopbackIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrLoopbackIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrLoopbackIp("::1")).toBe(true);
    expect(isPrivateOrLoopbackIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrLoopbackIp("93.184.216.34")).toBe(false);
  });

  it("rejects non-http protocols and private targets when SSRF protection is active (AC-6)", async () => {
    await expect(
      validateTargetUrl("file:///etc/passwd", { allowPrivateTargets: false }),
    ).rejects.toThrow(ValidationError);

    await expect(
      validateTargetUrl("http://127.0.0.1:3000/api", {
        allowPrivateTargets: false,
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      validateTargetUrl("https://internal.example.com/data", {
        allowPrivateTargets: false,
        lookup: async () => [{ address: "10.0.0.5", family: 4 }],
      }),
    ).rejects.toThrow(ValidationError);

    const allowed = await validateTargetUrl("https://api.example.com/data", {
      allowPrivateTargets: false,
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    });
    expect(allowed.hostname).toBe("api.example.com");
  });

  it("handles non-JSON responses, non-2xx statuses, and oversized bodies safely", async () => {
    const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

    const htmlRes = await safeFetchJson({
      url: "https://api.example.com/users",
      method: "GET",
      allowPrivateTargets: false,
      lookup: publicLookup,
      fetchImpl: async () =>
        new Response("<html>Error</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    });
    expect(htmlRes.ok).toBe(false);

    const status500 = await safeFetchJson({
      url: "https://api.example.com/users",
      method: "GET",
      allowPrivateTargets: false,
      lookup: publicLookup,
      fetchImpl: async () => new Response("Bad Gateway", { status: 502 }),
    });
    expect(status500).toMatchObject({ ok: false, httpStatus: 502 });

    const oversized = await safeFetchJson({
      url: "https://api.example.com/users",
      method: "GET",
      allowPrivateTargets: false,
      lookup: publicLookup,
      maxBytes: 20,
      fetchImpl: async () =>
        new Response(JSON.stringify({ huge: "012345678901234567890123456789" }), {
          status: 200,
        }),
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.errorMessage).toContain("bytes limit");
    }
  });
});
