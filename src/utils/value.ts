import type { JsonValue } from "@/types/generated/serde_json/JsonValue";

const NUMERIC_TYPE = /^(int|float|numeric|oid|serial)/;
const JSON_TYPES = ["json", "jsonb"];
const TRUE_LITERALS = ["t", "true"];
const FALSE_LITERALS = ["f", "false"];

export function coerceCellValue(value: JsonValue, typeName: string): JsonValue {
  const isNotText = typeof value !== "string";

  if (isNotText) {
    return value;
  }

  const type = typeName.toLowerCase();
  const isNumericType = NUMERIC_TYPE.test(type);
  const isBooleanType = type === "bool";
  const isJsonType = JSON_TYPES.includes(type);

  if (isNumericType) {
    const parsed = Number(value);
    const isExactNumber = Number.isFinite(parsed) && String(parsed) === value;
    return isExactNumber ? parsed : value;
  }

  if (isBooleanType) {
    if (TRUE_LITERALS.includes(value)) return true;
    if (FALSE_LITERALS.includes(value)) return false;
    return value;
  }

  if (isJsonType) {
    try {
      return JSON.parse(value) as JsonValue;
    } catch {
      return value;
    }
  }

  return value;
}

export function cellToText(value: JsonValue): string {
  const isNull = value === null;
  const isObject = typeof value === "object";

  if (isNull) return "";
  if (isObject) return JSON.stringify(value);
  return String(value);
}
