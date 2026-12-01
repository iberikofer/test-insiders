export type PrimitiveType = "string" | "number" | "boolean" | "null";

export type SchemaNode =
  | { kind: "primitive"; type: PrimitiveType }
  | { kind: "object"; properties: Record<string, SchemaNode> }
  | { kind: "array"; element: SchemaNode | null }
  | { kind: "union"; variants: SchemaNode[] };

export type DriftSeverity = "BREAKING" | "NON_BREAKING" | "WARNING";

export type DriftChangeType =
  | "MISSING_FIELD"
  | "ADDED_FIELD"
  | "TYPE_CHANGED"
  | "BECAME_NULL"
  | "NULL_RESOLVED"
  | "EMPTY_ARRAY"
  | "ARRAY_TYPE_EXPANDED";

export type CheckStatus =
  | "MATCH"
  | "NON_BREAKING_DRIFT"
  | "BREAKING_DRIFT"
  | "WARNING"
  | "ERROR";

export interface DriftItemInput {
  path: string;
  changeType: DriftChangeType;
  severity: DriftSeverity;
  expectedType: string;
  actualType: string;
  message: string;
}

