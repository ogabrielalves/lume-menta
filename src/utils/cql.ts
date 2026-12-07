import type { JsonValue } from "@/types/generated/serde_json/JsonValue";

const UNQUOTED_TYPES = [
  "tinyint",
  "smallint",
  "int",
  "bigint",
  "varint",
  "counter",
  "float",
  "double",
  "decimal",
  "boolean",
  "uuid",
  "timeuuid",
  "blob",
  "duration",
];
const UNQUOTED_VALUE = /^[A-Za-z0-9_.+-]+$/;
const GENERIC_TYPE = /^(list|set|map|tuple|vector)<(.*)>$/;
const FROZEN_TYPE = /^frozen<(.*)>$/;

function quoteText(text: string): string {
  return `'${text.replace(/'/g, "''")}'`;
}

function splitTypeArguments(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";

  for (const character of source) {
    const isSeparator = character === "," && depth === 0;

    if (character === "<") depth += 1;
    if (character === ">") depth -= 1;

    if (isSeparator) {
      parts.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  return [...parts, current.trim()];
}

function parseJson(value: JsonValue): JsonValue {
  const isText = typeof value === "string";

  if (!isText) return value;

  try {
    return JSON.parse(value) as JsonValue;
  } catch {
    return value;
  }
}

function formatUntyped(value: JsonValue): string {
  if (value === null) return "null";
  if (typeof value === "string") return quoteText(value);
  if (Array.isArray(value)) return `[${value.map(formatUntyped).join(", ")}]`;
  if (typeof value !== "object") return String(value);

  const fields = Object.entries(value).map(
    ([name, item]) => `${name}: ${formatUntyped(item ?? null)}`,
  );

  return `{${fields.join(", ")}}`;
}

function formatCollection(kind: string, types: string[], value: JsonValue): string | null {
  const isMap = kind === "map";
  const isObject = value !== null && typeof value === "object";

  if (!isObject) return null;

  if (isMap) {
    const entries = Object.entries(value).map(
      ([key, item]) => `${toCqlLiteral(key, types[0])}: ${toCqlLiteral(item ?? null, types[1])}`,
    );

    return `{${entries.join(", ")}}`;
  }

  if (!Array.isArray(value)) return null;

  const isTuple = kind === "tuple";
  const items = value.map((item, index) => toCqlLiteral(item, types[isTuple ? index : 0]));
  const list = items.join(", ");

  if (kind === "set") return `{${list}}`;

  return isTuple ? `(${list})` : `[${list}]`;
}

export function toCqlLiteral(value: JsonValue, typeName: string): string {
  if (value === null) return "NULL";

  const type = typeName.replace(FROZEN_TYPE, "$1");
  const generic = type.match(GENERIC_TYPE);

  if (generic) {
    const [, kind, typeArguments] = generic;
    const formatted = formatCollection(kind, splitTypeArguments(typeArguments), parseJson(value));

    return formatted ?? quoteText(String(value));
  }

  const isStructured = typeof value === "object";

  if (isStructured) return formatUntyped(value);

  const text = String(value);
  const isUnquoted = UNQUOTED_TYPES.includes(type) && UNQUOTED_VALUE.test(text);

  if (isUnquoted) return text;

  const parsed = parseJson(text);
  const isUserType = parsed !== null && typeof parsed === "object" && type !== "text";

  return isUserType ? formatUntyped(parsed) : quoteText(text);
}
