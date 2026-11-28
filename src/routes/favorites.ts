import { Hono } from "hono";
import type { AppEnv } from "../types";
import { HttpError, isUniqueViolation } from "../lib/errors";
import { fakeStore, type Product } from "../lib/fakestore";
import { parseId, readJson } from "../lib/validate";

// Montado em /clients/:id/favorites
export const favorites = new Hono<AppEnv>();

async function assertClientExists(db: D1Database, clientId: number) {
  const client = await db.prepare("SELECT id FROM clients WHERE id = ?").bind(clientId).first();
  if (!client) throw new HttpError(404, "Cliente não encontrado");
}

// POST /clients/:id/favorites — body: { "product_id": 1 }
favorites.post("/", async (c) => {
  const clientId = parseId(c.req.param("id"));
  await assertClientExists(c.env.DB, clientId);

  const body = await readJson(c);
  const raw = body.product_id ?? body.productId;
  const productId = typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (typeof productId !== "number" || !Number.isInteger(productId) || productId < 1) {
    throw new HttpError(422, "Dados inválidos", { product_id: "product_id deve ser um inteiro positivo" });
  }

  // O produto precisa existir na API externa
  const product = await fakeStore<Product>(`/products/${productId}`);
  if (!product) throw new HttpError(404, "Produto não encontrado na Fake Store API");

  // Proíbe duplicidade (client_id + product_id) — checagem explícita + UNIQUE no banco
  const duplicate = await c.env.DB.prepare("SELECT id FROM favorites WHERE client_id = ? AND product_id = ?")
    .bind(clientId, productId)
    .first();
  if (duplicate) throw new HttpError(409, "Produto já está nos favoritos deste cliente");

  try {
    const created = await c.env.DB.prepare(
      "INSERT INTO favorites (client_id, product_id) VALUES (?, ?) RETURNING id, client_id, product_id, created_at",
    )
      .bind(clientId, productId)
      .first();
    return c.json({ ...created, product }, 201);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "Produto já está nos favoritos deste cliente");
    throw err;
  }
});

// GET /clients/:id/favorites — favoritos do cliente, já com os dados do produto
favorites.get("/", async (c) => {
  const clientId = parseId(c.req.param("id"));
  await assertClientExists(c.env.DB, clientId);

  const { results } = await c.env.DB.prepare(
    "SELECT id, product_id, created_at FROM favorites WHERE client_id = ? ORDER BY created_at DESC, id DESC",
  )
    .bind(clientId)
    .all<{ id: number; product_id: number; created_at: string }>();

  const items = await Promise.all(
    results.map(async (fav) => ({
      ...fav,
      // Se a API externa falhar para um item, devolvemos product: null em vez de derrubar a lista
      product: await fakeStore<Product>(`/products/${fav.product_id}`).catch(() => null),
    })),
  );
  return c.json({ client_id: clientId, total: items.length, favorites: items });
});

// DELETE /clients/:id/favorites/:productId — remover favorito
favorites.delete("/:productId", async (c) => {
  const clientId = parseId(c.req.param("id"));
  const productId = parseId(c.req.param("productId"), "productId");
  await assertClientExists(c.env.DB, clientId);

  const result = await c.env.DB.prepare("DELETE FROM favorites WHERE client_id = ? AND product_id = ?")
    .bind(clientId, productId)
    .run();
  if (!result.meta.changes) throw new HttpError(404, "Favorito não encontrado para este cliente");
  return c.body(null, 204);
});
