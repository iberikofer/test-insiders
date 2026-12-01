import { describe, expect, it } from "vitest";
import { canonicalKey, inferSchema } from "@/domain/schema-infer";

describe("inferSchema", () => {
  it("infers deterministic nested object schemas regardless of key order", () => {
    const a = inferSchema({ b: "hello", a: { y: true, x: 42 } });
    const b = inferSchema({ a: { x: 1, y: false }, b: "world" });

    expect(canonicalKey(a)).toBe(canonicalKey(b));
    expect(a).toEqual({
      kind: "object",
      properties: {
        a: {
          kind: "object",
          properties: {
            x: { kind: "primitive", type: "number" },
            y: { kind: "primitive", type: "boolean" },
          },
        },
        b: { kind: "primitive", type: "string" },
      },
    });
  });

  it("infers empty arrays explicitly as array<empty>", () => {
    const schema = inferSchema({ tags: [] });
    expect(schema).toEqual({
      kind: "object",
      properties: {
        tags: { kind: "array", element: null },
      },
    });
  });

  it("merges object properties and nullable fields across array items", () => {
    const schema = inferSchema([
      { id: 1, nickname: "ali" },
      { id: 2, nickname: null, verified: true },
    ]);

    expect(schema).toEqual({
      kind: "array",
      element: {
        kind: "object",
        properties: {
          id: { kind: "primitive", type: "number" },
          nickname: {
            kind: "union",
            variants: [
              { kind: "primitive", type: "null" },
              { kind: "primitive", type: "string" },
            ],
          },
          verified: { kind: "primitive", type: "boolean" },
        },
      },
    });
  });

  it("deduplicates and sorts mixed primitive types inside arrays", () => {
    const schema = inferSchema({ values: [1, "two", 3, "four"] });
    expect(schema).toEqual({
      kind: "object",
      properties: {
        values: {
          kind: "array",
          element: {
            kind: "union",
            variants: [
              { kind: "primitive", type: "number" },
              { kind: "primitive", type: "string" },
            ],
          },
        },
      },
    });
  });
});

