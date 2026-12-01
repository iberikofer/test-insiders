import { describe, expect, it } from "vitest";
import { deriveCheckStatus, diffSchemas } from "@/domain/schema-diff";
import { inferSchema } from "@/domain/schema-infer";

describe("diffSchemas & deriveCheckStatus", () => {
  it("returns MATCH when schemas are structurally identical", () => {
    const base = inferSchema({ user: { id: 1, name: "A" }, roles: ["admin"] });
    const curr = inferSchema({ user: { id: 99, name: "B" }, roles: ["user"] });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toEqual([]);
    expect(deriveCheckStatus(diffs)).toBe("MATCH");
  });

  it("detects breaking changes for removed fields and type changes (AC-2)", () => {
    const base = inferSchema({ user: { age: 25 }, email: "a@b.com" });
    const curr = inferSchema({ user: { age: "25" } });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "$.email",
          changeType: "MISSING_FIELD",
          severity: "BREAKING",
        }),
        expect.objectContaining({
          path: "$.user.age",
          changeType: "TYPE_CHANGED",
          severity: "BREAKING",
          expectedType: "number",
          actualType: "string",
        }),
      ]),
    );
    expect(deriveCheckStatus(diffs)).toBe("BREAKING_DRIFT");
  });

  it("detects BECAME_NULL as BREAKING and NULL_RESOLVED as NON_BREAKING", () => {
    const base = inferSchema({ title: "Hello", note: null });
    const curr = inferSchema({ title: null, note: "Now set" });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "$.title",
          changeType: "BECAME_NULL",
          severity: "BREAKING",
        }),
        expect.objectContaining({
          path: "$.note",
          changeType: "NULL_RESOLVED",
          severity: "NON_BREAKING",
        }),
      ]),
    );
    expect(deriveCheckStatus(diffs)).toBe("BREAKING_DRIFT");
  });

  it("classifies newly added fields as NON_BREAKING (AC-3)", () => {
    const base = inferSchema({ id: 1 });
    const curr = inferSchema({ id: 1, nickname: "dev" });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({
      path: "$.nickname",
      changeType: "ADDED_FIELD",
      severity: "NON_BREAKING",
    });
    expect(deriveCheckStatus(diffs)).toBe("NON_BREAKING_DRIFT");
  });

  it("classifies typed array becoming empty as WARNING (AC-4)", () => {
    const base = inferSchema({ tags: ["ts", "node"] });
    const curr = inferSchema({ tags: [] });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({
      path: "$.tags",
      changeType: "EMPTY_ARRAY",
      severity: "WARNING",
    });
    expect(deriveCheckStatus(diffs)).toBe("WARNING");
  });

  it("classifies array element union expansion as WARNING", () => {
    const base = inferSchema({ tags: ["ts"] });
    const curr = inferSchema({ tags: ["ts", 42] });

    const diffs = diffSchemas(base, curr);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({
      path: "$.tags[]",
      changeType: "ARRAY_TYPE_EXPANDED",
      severity: "WARNING",
    });
  });

  it("detects root container change as BREAKING", () => {
    const base = inferSchema({ items: [1, 2] });
    const curr = inferSchema([1, 2]);

    const diffs = diffSchemas(base, curr);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({
      path: "$",
      changeType: "TYPE_CHANGED",
      severity: "BREAKING",
    });
  });
});

