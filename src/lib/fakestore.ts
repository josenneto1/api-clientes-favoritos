import { HttpError } from "./errors";

const BASE_URL = "https://fakestoreapi.com";

export type Product = {
  id: number;
  title: string;
  price: number;
  description: string;
  category: string;
  image: string;
  rating?: { rate: number; count: number };
};

/**
 * Faz GET na Fake Store API via Fetch.
 * Retorna null quando o recurso não existe (a API devolve corpo vazio/null).
 * Falhas de rede ou respostas inválidas viram 502 (Bad Gateway).
 */
export async function fakeStore<T>(path: string): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers: { Accept: "application/json", "User-Agent": "api-clientes-favoritos/1.0" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
  } catch {
    throw new HttpError(502, "Não foi possível acessar a Fake Store API");
  }
  if (!res.ok) throw new HttpError(502, `Fake Store API respondeu com status ${res.status}`);

  const text = await res.text();
  if (!text.trim() || text.trim() === "null") return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(502, "Resposta inválida da Fake Store API");
  }
}
