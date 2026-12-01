import type { SchemaNode } from "./types";

/**
 * Produces a stable string key for a SchemaNode so unions can be
 * deduplicated and sorted deterministically.
 */
export function canonicalKey(node: SchemaNode): string {
  switch (node.kind) {
    case "primitive":
      return `p:${node.type}`;
    case "array":
      return `a:${node.element ? canonicalKey(node.element) : "empty"}`;
    case "object": {
      const entries = Object.keys(node.properties)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${canonicalKey(node.properties[key])}`);
      return `o:{${entries.join(",")}}`;
    }
    case "union": {
      const keys = node.variants.map(canonicalKey).sort();
      return `u:(${keys.join("|")})`;
    }
  }
}

/**
 * Merges two SchemaNodes into a normalized SchemaNode.
 * Two objects merge their properties; differing types collapse into a sorted union.
 */
export function mergeSchemas(a: SchemaNode, b: SchemaNode): SchemaNode {
  if (canonicalKey(a) === canonicalKey(b)) {
    return a;
  }

  if (a.kind === "object" && b.kind === "object") {
    const allKeys = Array.from(
      new Set([...Object.keys(a.properties), ...Object.keys(b.properties)]),
    ).sort();
    const merged: Record<string, SchemaNode> = {};
    for (const key of allKeys) {
      const left = a.properties[key];
      const right = b.properties[key];
      if (left && right) {
        merged[key] = mergeSchemas(left, right);
      } else {
        merged[key] = left ?? right;
      }
    }
    return { kind: "object", properties: merged };
  }

  if (a.kind === "array" && b.kind === "array") {
    if (a.element === null) return b;
    if (b.element === null) return a;
    return { kind: "array", element: mergeSchemas(a.element, b.element) };
  }

  const rawVariants = [
    ...(a.kind === "union" ? a.variants : [a]),
    ...(b.kind === "union" ? b.variants : [b]),
  ];

  // Merge any object-to-object or array-to-array pairs inside the union
  const bucketed: SchemaNode[] = [];
  for (const variant of rawVariants) {
    if (variant.kind === "object") {
      const existingIdx = bucketed.findIndex((item) => item.kind === "object");
      if (existingIdx >= 0) {
        bucketed[existingIdx] = mergeSchemas(bucketed[existingIdx], variant);
        continue;
      }
    }
    if (variant.kind === "array") {
      const existingIdx = bucketed.findIndex((item) => item.kind === "array");
      if (existingIdx >= 0) {
        bucketed[existingIdx] = mergeSchemas(bucketed[existingIdx], variant);
        continue;
      }
    }
    bucketed.push(variant);
  }

  const deduped = new Map<string, SchemaNode>();
  for (const variant of bucketed) {
    deduped.set(canonicalKey(variant), variant);
  }

  const sorted = Array.from(deduped.entries())
    .sort(([k1], [k2]) => k1.localeCompare(k2))
    .map(([, v]) => v);

  if (sorted.length === 1) {
    return sorted[0];
  }
  return { kind: "union", variants: sorted };
}

/**
 * Infers a deterministic structural SchemaNode from any parsed JSON value.
 */
export function inferSchema(value: unknown): SchemaNode {
  if (value === null) {
    return { kind: "primitive", type: "null" };
  }
  if (typeof value === "string") {
    return { kind: "primitive", type: "string" };
  }
  if (typeof value === "number") {
    return { kind: "primitive", type: "number" };
  }
  if (typeof value === "boolean") {
    return { kind: "primitive", type: "boolean" };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { kind: "array", element: null };
    }
    let elementSchema = inferSchema(value[0]);
    for (let i = 1; i < value.length; i += 1) {
      elementSchema = mergeSchemas(elementSchema, inferSchema(value[i]));
    }
    return { kind: "array", element: elementSchema };
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const properties: Record<string, SchemaNode> = {};
    for (const key of Object.keys(record).sort()) {
      const propVal = record[key];
      if (propVal !== undefined) {
        properties[key] = inferSchema(propVal);
      }
    }
    return { kind: "object", properties };
  }

  throw new Error(`Unsupported JSON value type: ${typeof value}`);
}

