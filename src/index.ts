import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./types";
import { HttpError } from "./lib/errors";
import { clients } from "./routes/clients";
import { favorites } from "./routes/favorites";
import { categories, products } from "./routes/products";

const app = new Hono<AppEnv>();

// CORS habilitado para o front-end (Cloudflare Pages) consumir a API
app.use("*", cors());

app.get("/", (c) =>
  c.json({
    name: "API de Clientes e Favoritos",
    version: "1.0.0",
    endpoints: [
      "POST /clients", "GET /clients", "GET /clients/:id", "PUT /clients/:id", "DELETE /clients/:id",
      "GET /products", "GET /products/:id", "GET /categories",
      "POST /clients/:id/favorites", "GET /clients/:id/favorites", "DELETE /clients/:id/favorites/:productId",
    ],
  }),
);

app.route("/clients/:id/favorites", favorites);
app.route("/clients", clients);
app.route("/products", products);
app.route("/categories", categories);

app.notFound((c) => c.json({ error: "Rota não encontrada" }, 404));

// Tratamento centralizado de erros: HttpError vira resposta controlada; o resto vira 500.
app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json(
      { error: err.message, ...(err.details ? { details: err.details } : {}) },
      err.status as ContentfulStatusCode,
    );
  }
  console.error("Erro não tratado:", err);
  return c.json({ error: "Erro interno do servidor" }, 500);
});

export default app;
