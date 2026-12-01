import type { SchemaNode } from "@/domain/types";

interface FlatRow {
  path: string;
  typeLabel: string;
}

function formatLeafType(node: SchemaNode | null): string {
  if (node === null) return "empty";
  if (node.kind === "primitive") return node.type;
  if (node.kind === "object") return "object";
  if (node.kind === "array") {
    return node.element ? `array<${formatLeafType(node.element)}>` : "array<empty>";
  }
  return node.variants.map(formatLeafType).join(" | ");
}

function flattenSchema(node: SchemaNode, path = "$", rows: FlatRow[] = []): FlatRow[] {
  if (node.kind === "object") {
    const keys = Object.keys(node.properties).sort();
    if (keys.length === 0) {
      rows.push({ path, typeLabel: "object (empty)" });
      return rows;
    }
    for (const key of keys) {
      const childPath = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
        ? `${path}.${key}`
        : `${path}[${JSON.stringify(key)}]`;
      const child = node.properties[key];
      if (child.kind === "object") {
        rows.push({ path: childPath, typeLabel: "object" });
        flattenSchema(child, childPath, rows);
      } else if (child.kind === "array") {
        rows.push({ path: childPath, typeLabel: formatLeafType(child) });
        if (child.element && child.element.kind === "object") {
          flattenSchema(child.element, `${childPath}[]`, rows);
        }
      } else {
        rows.push({ path: childPath, typeLabel: formatLeafType(child) });
      }
    }
    return rows;
  }

  if (node.kind === "array") {
    rows.push({ path, typeLabel: formatLeafType(node) });
    if (node.element && node.element.kind === "object") {
      flattenSchema(node.element, `${path}[]`, rows);
    }
    return rows;
  }

  rows.push({ path, typeLabel: formatLeafType(node) });
  return rows;
}

export function SchemaTree({ schema }: { schema: SchemaNode }) {
  const rows = flattenSchema(schema);

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/60">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Inferred baseline JSON schema paths and types</caption>
        <thead>
          <tr className="border-b border-slate-800 bg-slate-900/70 text-xs uppercase tracking-wider text-slate-400">
            <th scope="col" className="px-3.5 py-2.5 font-medium">
              JSON Path
            </th>
            <th scope="col" className="px-3.5 py-2.5 font-medium">
              Expected Type
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70 font-mono text-xs">
          {rows.map((row) => (
            <tr key={row.path} className="hover:bg-slate-900/40">
              <th scope="row" className="px-3.5 py-2 font-normal text-slate-200">
                {row.path}
              </th>
              <td className="px-3.5 py-2 text-sky-300">{row.typeLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

