import { canonicalKey } from "./schema-infer";
import type { CheckStatus, DriftItemInput, SchemaNode } from "./types";

function joinPath(base: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
    ? `${base}.${key}`
    : `${base}[${JSON.stringify(key)}]`;
}

export function formatSchemaType(node: SchemaNode | null): string {
  if (node === null) {
    return "empty";
  }
  switch (node.kind) {
    case "primitive":
      return node.type;
    case "object":
      return "object";
    case "array":
      return node.element === null
        ? "array<empty>"
        : `array<${formatSchemaType(node.element)}>`;
    case "union":
      return node.variants.map((v) => formatSchemaType(v)).join(" | ");
  }
}

function isNullPrimitive(node: SchemaNode): boolean {
  return node.kind === "primitive" && node.type === "null";
}

function containsVariant(unionNode: SchemaNode, target: SchemaNode): boolean {
  if (unionNode.kind !== "union") {
    return canonicalKey(unionNode) === canonicalKey(target);
  }
  const targetKey = canonicalKey(target);
  return unionNode.variants.some((v) => canonicalKey(v) === targetKey);
}

function hasNullVariant(node: SchemaNode): boolean {
  if (isNullPrimitive(node)) return true;
  return node.kind === "union" && node.variants.some(isNullPrimitive);
}

function getVariants(node: SchemaNode): SchemaNode[] {
  return node.kind === "union" ? node.variants : [node];
}

/**
 * Compares a baseline SchemaNode against a current SchemaNode and emits
 * deterministic DriftItemInput records according to SRS FR-8.
 */
export function diffSchemas(
  baseline: SchemaNode,
  current: SchemaNode,
  path = "$",
): DriftItemInput[] {
  if (canonicalKey(baseline) === canonicalKey(current)) {
    return [];
  }

  // Baseline was strictly null, now concrete (non-null) value
  if (isNullPrimitive(baseline) && !isNullPrimitive(current)) {
    const actualType = formatSchemaType(current);
    return [
      {
        path,
        changeType: "NULL_RESOLVED",
        severity: "NON_BREAKING",
        expectedType: "null",
        actualType,
        message: `${path} resolved from null to ${actualType}`,
      },
    ];
  }

  // Baseline did not allow null, now became strictly null
  if (!hasNullVariant(baseline) && isNullPrimitive(current)) {
    const expectedType = formatSchemaType(baseline);
    return [
      {
        path,
        changeType: "BECAME_NULL",
        severity: "BREAKING",
        expectedType,
        actualType: "null",
        message: `${path} became null (expected ${expectedType})`,
      },
    ];
  }

  // Baseline is a union (e.g. string | null)
  if (baseline.kind === "union") {
    const currentVariants = getVariants(current);
    const allAllowed = currentVariants.every((cv) => containsVariant(baseline, cv));
    if (allAllowed) {
      return [];
    }
    return [
      {
        path,
        changeType: "TYPE_CHANGED",
        severity: "BREAKING",
        expectedType: formatSchemaType(baseline),
        actualType: formatSchemaType(current),
        message: `${path} changed type from ${formatSchemaType(baseline)} to ${formatSchemaType(current)}`,
      },
    ];
  }

  // Current became a union (when baseline was non-union)
  if (current.kind === "union") {
    if (!hasNullVariant(baseline) && hasNullVariant(current)) {
      return [
        {
          path,
          changeType: "BECAME_NULL",
          severity: "BREAKING",
          expectedType: formatSchemaType(baseline),
          actualType: formatSchemaType(current),
          message: `${path} became nullable (${formatSchemaType(current)}, expected ${formatSchemaType(baseline)})`,
        },
      ];
    }
    return [
      {
        path,
        changeType: "TYPE_CHANGED",
        severity: "BREAKING",
        expectedType: formatSchemaType(baseline),
        actualType: formatSchemaType(current),
        message: `${path} changed type from ${formatSchemaType(baseline)} to ${formatSchemaType(current)}`,
      },
    ];
  }

  // Both are objects
  if (baseline.kind === "object" && current.kind === "object") {
    const diffs: DriftItemInput[] = [];
    const baseKeys = Object.keys(baseline.properties).sort();
    const currKeys = Object.keys(current.properties).sort();

    for (const key of baseKeys) {
      const childPath = joinPath(path, key);
      if (!(key in current.properties)) {
        const expectedType = formatSchemaType(baseline.properties[key]);
        diffs.push({
          path: childPath,
          changeType: "MISSING_FIELD",
          severity: "BREAKING",
          expectedType,
          actualType: "missing",
          message: `${childPath} is missing (expected ${expectedType})`,
        });
      } else {
        diffs.push(
          ...diffSchemas(baseline.properties[key], current.properties[key], childPath),
        );
      }
    }

    for (const key of currKeys) {
      if (!(key in baseline.properties)) {
        const childPath = joinPath(path, key);
        const actualType = formatSchemaType(current.properties[key]);
        diffs.push({
          path: childPath,
          changeType: "ADDED_FIELD",
          severity: "NON_BREAKING",
          expectedType: "absent",
          actualType,
          message: `${childPath} added (${actualType})`,
        });
      }
    }

    return diffs;
  }

  // Both are arrays
  if (baseline.kind === "array" && current.kind === "array") {
    if (baseline.element === null && current.element === null) {
      return [];
    }
    if (baseline.element !== null && current.element === null) {
      return [
        {
          path,
          changeType: "EMPTY_ARRAY",
          severity: "WARNING",
          expectedType: formatSchemaType(baseline),
          actualType: "array<empty>",
          message: `${path} returned an empty array; element contract could not be verified`,
        },
      ];
    }
    if (baseline.element === null && current.element !== null) {
      const actualType = formatSchemaType(current);
      return [
        {
          path,
          changeType: "ARRAY_TYPE_EXPANDED",
          severity: "NON_BREAKING",
          expectedType: "array<empty>",
          actualType,
          message: `${path} previously empty array now contains ${formatSchemaType(current.element)}`,
        },
      ];
    }

    const baseElem = baseline.element!;
    const currElem = current.element!;

    // Detect array element union expansion (e.g. array<string> -> array<string | number>)
    if (currElem.kind === "union") {
      const baseVariants = getVariants(baseElem);
      const allBasePreserved = baseVariants.every((bv) =>
        containsVariant(currElem, bv),
      );
      if (allBasePreserved && currElem.variants.length > baseVariants.length) {
        return [
          {
            path: `${path}[]`,
            changeType: "ARRAY_TYPE_EXPANDED",
            severity: "WARNING",
            expectedType: formatSchemaType(baseElem),
            actualType: formatSchemaType(currElem),
            message: `${path}[] gained additional element types (${formatSchemaType(baseElem)} -> ${formatSchemaType(currElem)})`,
          },
        ];
      }
    }

    return diffSchemas(baseElem, currElem, `${path}[]`);
  }

  // Incompatible kinds or primitive types
  const expectedType = formatSchemaType(baseline);
  const actualType = formatSchemaType(current);
  return [
    {
      path,
      changeType: "TYPE_CHANGED",
      severity: "BREAKING",
      expectedType,
      actualType,
      message: `${path} changed type from ${expectedType} to ${actualType}`,
    },
  ];
}

/**
 * Derives overall CheckRun status in strict severity priority order (SRS FR-9).
 */
export function deriveCheckStatus(
  items: DriftItemInput[],
): Exclude<CheckStatus, "ERROR"> {
  if (items.some((item) => item.severity === "BREAKING")) {
    return "BREAKING_DRIFT";
  }
  if (items.some((item) => item.severity === "WARNING")) {
    return "WARNING";
  }
  if (items.some((item) => item.severity === "NON_BREAKING")) {
    return "NON_BREAKING_DRIFT";
  }
  return "MATCH";
}

