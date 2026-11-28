import type { Context } from "hono";
import { HttpError } from "./errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Converte um parâmetro de rota em inteiro positivo ou lança 400. */
export function parseId(value: string | undefined, label = "id"): number {
  if (!value || !/^\d+$/.test(value) || Number(value) < 1) {
    throw new HttpError(400, `Parâmetro '${label}' inválido: deve ser um inteiro positivo`);
  }
  return Number(value);
}

/** Lê o corpo JSON, garantindo que seja um objeto. */
export async function readJson(c: Context): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HttpError(400, "Corpo da requisição inválido: envie um JSON válido");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "Corpo da requisição inválido: esperado um objeto JSON");
  }
  return body as Record<string, unknown>;
}

export type ClientInput = { name: string; email: string; password?: string };

/**
 * Valida os dados de cliente.
 * No POST a senha é obrigatória; no PUT ela é opcional (só troca se enviada).
 */
export function validateClient(body: Record<string, unknown>, passwordRequired: boolean): ClientInput {
  const errors: Record<string, string> = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body.password;

  if (name.length < 2 || name.length > 100) errors.name = "Nome é obrigatório (2 a 100 caracteres)";
  if (!EMAIL_RE.test(email) || email.length > 254) errors.email = "E-mail inválido";

  if (password === undefined || password === null || password === "") {
    if (passwordRequired) errors.password = "Senha é obrigatória";
  } else if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    errors.password = "Senha deve ter entre 8 e 72 caracteres";
  }

  if (Object.keys(errors).length) {
    throw new HttpError(422, "Dados inválidos", errors);
  }
  return { name, email, password: typeof password === "string" && password ? password : undefined };
}
