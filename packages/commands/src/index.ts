import { request, type CommandError, type CommandRequest } from "./schema";

export * from "./schema";

export type Parsed = { ok: true; request: CommandRequest } | { ok: false; error: CommandError };

/** Valida una petición que llega de fuera. No lanza: el fallo es un error con la misma forma que los demás. */
export function parseRequest(input: unknown): Parsed {
  const result = request.safeParse(input);
  if (result.success) return { ok: true, request: result.data };
  const issues = result.error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message }));
  const at = result.error.issues[0]?.path;
  const commandIndex = at?.[0] === "commands" && typeof at[1] === "number" ? at[1] : undefined;
  return {
    ok: false,
    error: {
      code: "invalid_request",
      message: "La petición no cumple el contrato.",
      issues,
      ...(commandIndex !== undefined ? { commandIndex } : {}),
    },
  };
}
