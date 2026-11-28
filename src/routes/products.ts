import { Hono } from "hono";
import type { AppEnv } from "../types";
import { HttpError } from "../lib/errors";
import { fakeStore, type Product } from "../lib/fakestore";
import { parseId } from "../lib/validate";

export const products = new Hono<AppEnv>();
export const categories = new Hono<AppEnv>();

// GET /products — lista produtos da Fake Store API
// Filtros opcionais: ?category=jewelery&limit=5&sort=desc
products.get("/", async (c) => {
  const category = c.req.query("category");
  const limit = c.req.query("limit");
  const sort = c.req.query("sort");

  const errors: Record<string, string> = {};
  if (limit !== undefined && !/^\d+$/.test(limit)) errors.limit = "limit deve ser um inteiro positivo";
  if (sort !== undefined && sort !== "asc" && sort !== "desc") errors.sort = "sort deve ser 'asc' ou 'desc'";
  if (Object.keys(errors).length) throw new HttpError(422, "Parâmetros inválidos", errors);

  const qs = new URLSearchParams();
  if (limit) qs.set("limit", limit);
  if (sort) qs.set("sort", sort);
  const suffix = qs.toString() ? `?${qs}` : "";

  const path = category ? `/products/category/${encodeURIComponent(category)}` : "/products";
  const list = await fakeStore<Product[]>(`${path}${suffix}`);
  return c.json(list ?? []);
});

// GET /products/:id — produto específico
products.get("/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const product = await fakeStore<Product>(`/products/${id}`);
  if (!product) throw new HttpError(404, "Produto não encontrado");
  return c.json(product);
});

// GET /categories — lista de categorias
categories.get("/", async (c) => {
  const list = await fakeStore<string[]>("/products/categories");
  return c.json(list ?? []);
});
