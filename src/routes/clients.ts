import { Hono } from "hono";
import type { AppEnv } from "../types";
import { HttpError, isUniqueViolation } from "../lib/errors";
import { hashPassword } from "../lib/password";
import { parseId, readJson, validateClient } from "../lib/validate";

// Nunca expõe password_hash nas respostas.
const PUBLIC_FIELDS = "id, name, email, created_at";

export const clients = new Hono<AppEnv>();

// POST /clients — cadastrar cliente
clients.post("/", async (c) => {
  const data = validateClient(await readJson(c), true);

  const existing = await c.env.DB.prepare("SELECT id FROM clients WHERE email = ?").bind(data.email).first();
  if (existing) throw new HttpError(409, "E-mail já cadastrado");

  const passwordHash = await hashPassword(data.password!);
  try {
    const created = await c.env.DB.prepare(
      `INSERT INTO clients (name, email, password_hash) VALUES (?, ?, ?) RETURNING ${PUBLIC_FIELDS}`,
    )
      .bind(data.name, data.email, passwordHash)
      .first<{ id: number }>();
    return c.json(created, 201, { Location: `/clients/${created!.id}` });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "E-mail já cadastrado");
    throw err;
  }
});

// GET /clients — listar clientes (paginação opcional: ?limit=&offset=)
clients.get("/", async (c) => {
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 50, 1), 100);
  const offset = Math.max(Number(c.req.query("offset")) || 0, 0);

  const { results } = await c.env.DB.prepare(
    `SELECT ${PUBLIC_FIELDS} FROM clients ORDER BY id LIMIT ? OFFSET ?`,
  )
    .bind(limit, offset)
    .all();
  return c.json(results);
});

// GET /clients/:id — consultar cliente por ID
clients.get("/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const client = await c.env.DB.prepare(`SELECT ${PUBLIC_FIELDS} FROM clients WHERE id = ?`).bind(id).first();
  if (!client) throw new HttpError(404, "Cliente não encontrado");
  return c.json(client);
});

// PUT /clients/:id — atualizar cadastro (senha opcional)
clients.put("/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const data = validateClient(await readJson(c), false);

  const current = await c.env.DB.prepare("SELECT id FROM clients WHERE id = ?").bind(id).first();
  if (!current) throw new HttpError(404, "Cliente não encontrado");

  const emailOwner = await c.env.DB.prepare("SELECT id FROM clients WHERE email = ? AND id != ?")
    .bind(data.email, id)
    .first();
  if (emailOwner) throw new HttpError(409, "E-mail já cadastrado");

  const passwordHash = data.password ? await hashPassword(data.password) : null;
  try {
    const updated = await c.env.DB.prepare(
      `UPDATE clients
          SET name = ?, email = ?, password_hash = COALESCE(?, password_hash)
        WHERE id = ?
        RETURNING ${PUBLIC_FIELDS}`,
    )
      .bind(data.name, data.email, passwordHash, id)
      .first();
    return c.json(updated);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "E-mail já cadastrado");
    throw err;
  }
});

// DELETE /clients/:id — excluir cliente (e seus favoritos)
clients.delete("/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const [, result] = await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM favorites WHERE client_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM clients WHERE id = ?").bind(id),
  ]);
  if (!result.meta.changes) throw new HttpError(404, "Cliente não encontrado");
  return c.body(null, 204);
});
