export type TypeKind = "int" | "num" | "money" | "text" | "ts" | "bool" | "json" | "uuid";

const TYPE_RULES: { kind: TypeKind; pattern: RegExp }[] = [
  { kind: "uuid", pattern: /^(uuid|timeuuid)/ },
  { kind: "money", pattern: /^money/ },
  {
    kind: "int",
    pattern:
      /^(int|tinyint|smallint|mediumint|bigint|serial|bigserial|smallserial|oid|varint|counter)/,
  },
  { kind: "num", pattern: /^(numeric|decimal|float|double|real)/ },
  { kind: "ts", pattern: /^(timestamp|date|time|year|interval)/ },
  { kind: "bool", pattern: /^bool/ },
  { kind: "json", pattern: /^json/ },
];

export function getTypeKind(typeName: string): TypeKind {
  const normalized = typeName.toLowerCase();
  const rule = TYPE_RULES.find((item) => item.pattern.test(normalized));

  return rule?.kind ?? "text";
}
