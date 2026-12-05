import { invoke } from "@tauri-apps/api/core";
import type { ErrorKind } from "@/types/generated/ErrorKind";
import type { ErrorPayload } from "@/types/generated/ErrorPayload";

export class ApiError extends Error {
  readonly kind: ErrorKind | "unknown";

  constructor(kind: ErrorKind | "unknown", message: string) {
    super(message);
    this.kind = kind;
  }
}

function isErrorPayload(value: unknown): value is ErrorPayload {
  const isObject = typeof value === "object" && value !== null;

  if (!isObject) return false;

  return "kind" in value && "message" in value;
}

export function getErrorMessage(error: unknown): string {
  const isError = error instanceof Error;

  return isError ? error.message : String(error);
}

export async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    if (isErrorPayload(error)) {
      throw new ApiError(error.kind, error.message);
    }

    throw new ApiError("unknown", getErrorMessage(error));
  }
}
