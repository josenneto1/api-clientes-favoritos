# API de Cadastro de Clientes e Gerenciamento de Produtos Favoritos

API REST para cadastrar clientes, consultar produtos de uma API externa (Fake Store API) e gerenciar a lista de produtos favoritos de cada cliente.

- **Linguagem/framework:** TypeScript + [Hono](https://hono.dev) (compatível com Cloudflare Workers)
- **Hospedagem:** Cloudflare Workers
- **Banco de dados:** Cloudflare D1 (SQLite)
- **Configuração e publicação:** Wrangler
- **API externa:** [Fake Store API](https://fakestoreapi.com/docs), consumida com `fetch`
- **Segurança de senha:** hash PBKDF2-SHA256 com salt aleatório (Web Crypto)

| Item | Link |
| --- | --- |
| API publicada | `https://api-clientes-favoritos.SEU-USUARIO.workers.dev` |
| Repositório | `https://github.com/SEU-USUARIO/api-clientes-favoritos` |
| Front-end (desafio) | `https://SEU-PROJETO.pages.dev` |

> Substitua os links acima depois de publicar.

---

## Arquitetura

```
Cliente HTTP (Postman / navegador / app)
        │
        ▼
Cloudflare Worker (Hono) ───► Cloudflare D1  (clients, favorites)
        │
        └──────────────────► Fake Store API  (produtos e categorias, via fetch)
```

Os produtos **não** são cadastrados no banco. A tabela `favorites` guarda apenas o `product_id` da Fake Store API, e os dados do produto são buscados na API externa quando necessário.

## Estrutura do projeto

```
.
├── src/
│   ├── index.ts              # App Hono: CORS, rotas, 404 e tratamento global de erros
│   ├── types.ts              # Tipo dos bindings (D1)
│   ├── routes/
│   │   ├── clients.ts        # CRUD de clientes
│   │   ├── products.ts       # /products e /categories (Fake Store API)
│   │   └── favorites.ts      # Favoritos do cliente
│   └── lib/
│       ├── errors.ts         # HttpError e detecção de UNIQUE
│       ├── fakestore.ts      # Cliente HTTP da Fake Store API
│       ├── password.ts       # Hash de senha (PBKDF2)
│       └── validate.ts       # Validação de entrada
├── migrations/0001_init.sql  # Criação das tabelas no D1
├── docs/postman_collection.json
├── frontend/index.html       # Desafio opcional (HTML/CSS/JS puro)
├── wrangler.toml
└── package.json
```

---

## Pré-requisitos

- [Node.js](https://nodejs.org) 18 ou superior
- Conta gratuita na [Cloudflare](https://dash.cloudflare.com/sign-up)
- Git

## Configuração e execução

### 1. Instalar dependências

```bash
npm install
```

### 2. Autenticar o Wrangler na Cloudflare

```bash
npx wrangler login
```

### 3. Criar o banco D1

```bash
npx wrangler d1 create clientes-favoritos-db
```

O comando exibe um `database_id`. Copie e cole em `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "clientes-favoritos-db"
database_id = "COLE_AQUI_O_DATABASE_ID"   # <- substitua
```

### 4. Criar as tabelas

```bash
npm run db:migrate:local    # banco local (desenvolvimento)
npm run db:migrate:remote   # banco na Cloudflare (produção)
```

Confirme com `y` quando o Wrangler pedir.

### 5. Rodar localmente

```bash
npm run dev
```

A API sobe em `http://localhost:8787`.

### 6. Publicar na Cloudflare

```bash
npm run db:migrate:remote   # se ainda não executou
npm run deploy
```

Ao final, o Wrangler mostra a URL pública `https://api-clientes-favoritos.<seu-subdominio>.workers.dev`.

> Se for a primeira vez que você publica um Worker na conta, o Wrangler pode pedir para registrar um subdomínio `workers.dev`.

---

## Modelagem do banco de dados

```
clients                          favorites
├── id PK AUTOINCREMENT          ├── id PK AUTOINCREMENT
├── name                         ├── client_id FK → clients.id (ON DELETE CASCADE)
├── email UNIQUE                 ├── product_id (ID na Fake Store API)
├── password_hash                ├── created_at
└── created_at                   └── UNIQUE (client_id, product_id)
```

Relação **1 : N**: um cliente possui vários favoritos. A restrição `UNIQUE (client_id, product_id)` impede, no próprio banco, o mesmo produto duas vezes na lista do mesmo cliente. Ao excluir um cliente, seus favoritos são removidos junto.

---

## Documentação dos endpoints

Todas as respostas são JSON (exceto as `204 No Content`). Erros seguem o formato:

```json
{ "error": "Mensagem legível", "details": { "campo": "o que está errado" } }
```

(`details` aparece apenas em erros de validação.)

### Resumo

| Método | Endpoint | Descrição | Sucesso |
| --- | --- | --- | --- |
| POST | `/clients` | Cadastrar cliente | 201 |
| GET | `/clients` | Listar clientes | 200 |
| GET | `/clients/:id` | Consultar cliente por ID | 200 |
| PUT | `/clients/:id` | Atualizar cadastro | 200 |
| DELETE | `/clients/:id` | Excluir cliente | 204 |
| GET | `/products` | Listar produtos externos | 200 |
| GET | `/products/:id` | Consultar produto específico | 200 |
| GET | `/categories` | Listar categorias | 200 |
| POST | `/clients/:id/favorites` | Adicionar produto aos favoritos | 201 |
| GET | `/clients/:id/favorites` | Listar favoritos do cliente | 200 |
| DELETE | `/clients/:id/favorites/:productId` | Remover produto dos favoritos | 204 |

### Clientes

#### `POST /clients`

Corpo:

```json
{ "name": "Maria Silva", "email": "maria@email.com", "password": "senha12345" }
```

Resposta `201 Created` (cabeçalho `Location: /clients/1`). A senha **nunca** é devolvida:

```json
{ "id": 1, "name": "Maria Silva", "email": "maria@email.com", "created_at": "2026-11-26 14:30:00" }
```

Erros: `422` dados inválidos · `409` e-mail já cadastrado · `400` JSON inválido.

#### `GET /clients`

Query opcional: `limit` (1–100, padrão 50) e `offset`. Retorna um array de clientes (sem senha).

#### `GET /clients/:id`

Erros: `400` ID inválido · `404` cliente não encontrado.

#### `PUT /clients/:id`

Corpo: `name` e `email` obrigatórios; `password` opcional (só altera a senha se enviada).

```json
{ "name": "Maria Souza", "email": "maria.souza@email.com" }
```

Erros: `400` · `404` · `409` (e-mail em uso por outro cliente) · `422`.

#### `DELETE /clients/:id`

Remove o cliente e todos os seus favoritos. Resposta `204`. Erros: `400` · `404`.

### Produtos (Fake Store API)

#### `GET /products`

Query opcional: `category`, `limit` (inteiro) e `sort` (`asc` ou `desc`).

```
GET /products?category=jewelery&limit=3&sort=desc
```

Erros: `422` parâmetros inválidos · `502` Fake Store API indisponível.

#### `GET /products/:id`

Erros: `400` ID inválido · `404` produto inexistente · `502`.

#### `GET /categories`

```json
["electronics", "jewelery", "men's clothing", "women's clothing"]
```

### Favoritos

#### `POST /clients/:id/favorites`

Corpo:

```json
{ "product_id": 1 }
```

Resposta `201 Created`, já com os dados do produto:

```json
{
  "id": 1, "client_id": 1, "product_id": 1, "created_at": "2026-11-26 14:35:00",
  "product": { "id": 1, "title": "...", "price": 109.95, "category": "...", "image": "..." }
}
```

Erros: `404` cliente ou produto inexistente · `409` produto já favoritado por este cliente · `422` `product_id` inválido.

#### `GET /clients/:id/favorites`

```json
{
  "client_id": 1,
  "total": 1,
  "favorites": [
    { "id": 1, "product_id": 1, "created_at": "2026-11-26 14:35:00", "product": { "id": 1, "title": "..." } }
  ]
}
```

Erros: `404` cliente não encontrado.

#### `DELETE /clients/:id/favorites/:productId`

Resposta `204`. Erros: `404` cliente ou favorito inexistente · `400` IDs inválidos.

---

## Validação, erros e status HTTP

| Campo | Regra |
| --- | --- |
| `name` | texto de 2 a 100 caracteres (espaços nas pontas são removidos) |
| `email` | formato válido, até 254 caracteres, normalizado para minúsculas, único |
| `password` | 8 a 72 caracteres (obrigatória no cadastro, opcional na atualização) |
| `product_id` | inteiro positivo que exista na Fake Store API |
| IDs de rota | inteiros positivos |

| Código | Quando |
| --- | --- |
| 200 / 201 / 204 | Sucesso / criado / sucesso sem corpo |
| 400 | JSON malformado ou ID de rota inválido |
| 404 | Cliente, produto, favorito ou rota inexistente |
| 409 | E-mail duplicado ou favorito duplicado |
| 422 | Campos inválidos (com `details` por campo) |
| 500 | Erro interno inesperado (detalhes só no log do Worker) |
| 502 | Falha ao consultar a Fake Store API |

## Segurança da senha

A senha é transformada com **PBKDF2-SHA256** (100.000 iterações, 16 bytes de salt aleatório por usuário) usando a Web Crypto API nativa do Workers. É salva em `password_hash` no formato `pbkdf2_sha256$iterações$salt$hash`. A senha em texto puro nunca é gravada nem retornada.

---

## Testes da API

### Postman

Importe `docs/postman_collection.json`, ajuste a variável `baseUrl` (local ou URL do Worker) e execute a coleção com o **Runner**, na ordem das pastas. Cada requisição já traz testes automáticos de status. A coleção usa `{{$timestamp}}` no e-mail para poder ser rodada várias vezes.

### Checklist da atividade

Troque `$API` pela URL base (ex.: `export API=http://localhost:8787`).

| # | Teste | Comando | Resultado esperado |
| --- | --- | --- | --- |
| 1 | Cadastro de clientes | `curl -i -X POST $API/clients -H "Content-Type: application/json" -d '{"name":"Maria Silva","email":"maria@email.com","password":"senha12345"}'` | `201` e cliente sem senha |
| 2 | Consulta de clientes | `curl $API/clients` e `curl $API/clients/1` | `200` |
| 3 | Atualização e exclusão | `curl -X PUT $API/clients/1 -H "Content-Type: application/json" -d '{"name":"Maria Souza","email":"maria@email.com"}'` e `curl -i -X DELETE $API/clients/1` | `200` e `204` |
| 4 | Produtos na API externa | `curl $API/products` e `curl $API/products/1` | `200` com dados da Fake Store |
| 5 | Categorias | `curl $API/categories` | `200` com 4 categorias |
| 6 | Adicionar favoritos | `curl -i -X POST $API/clients/1/favorites -H "Content-Type: application/json" -d '{"product_id":1}'` | `201` |
| 7 | Consultar favoritos | `curl $API/clients/1/favorites` | `200` com `total` e produtos |
| 8 | Remover favoritos | `curl -i -X DELETE $API/clients/1/favorites/1` | `204` |
| 9 | Favoritar duas vezes | repetir o teste 6 com o mesmo produto | `409` |
| 10 | Persistência no banco | `npx wrangler d1 execute clientes-favoritos-db --remote --command "SELECT * FROM favorites"` | linhas gravadas no D1 |

Para ver o hash salvo (prova de que a senha não está em texto puro):

```bash
npx wrangler d1 execute clientes-favoritos-db --remote --command "SELECT id, email, password_hash FROM clients"
```

---

## Desafio extra: front-end

Interface web em `frontend/index.html` (HTML, CSS e JavaScript puros, sem build) que consome a API:

- cadastro de cliente com validação e mensagens de erro por campo;
- catálogo com imagem, título, preço e filtro por categoria;
- detalhe do produto em modal, com botão de favoritar;
- lista "Favoritos" com remoção;
- edição e exclusão do cadastro;
- estados de carregamento, mensagens de sucesso/erro (ex.: produto já favoritado) e layout responsivo.

A API já responde com **CORS** habilitado.

> Como a API não tem login, o front-end guarda no navegador o cliente cadastrado. Quem já tem cadastro pode voltar informando o ID do cliente.

### Executar localmente

1. Rode a API (`npm run dev`).
2. Sirva a pasta do front-end: `npx wrangler pages dev frontend` (ou abra `frontend/index.html` no navegador).
3. Para usar a API publicada, abra com `?api=` ou edite a constante `API_URL` no início do `<script>`:

```
http://localhost:8788/?api=https://api-clientes-favoritos.SEU-USUARIO.workers.dev
```

### Publicar no Cloudflare Pages

Antes de publicar, edite `API_URL` em `frontend/index.html` para a URL do seu Worker. Depois:

```bash
npx wrangler pages deploy frontend --project-name=SEU-PROJETO
```

---

## Solução de problemas

- **`database_id` inválido ao publicar:** confira se colou o ID retornado por `wrangler d1 create` em `wrangler.toml`.
- **`no such table: clients`:** rode `npm run db:migrate:local` (dev) ou `npm run db:migrate:remote` (produção).
- **502 em `/products`:** a Fake Store API está fora do ar ou lenta; tente novamente em instantes.
- **Front-end não conecta:** verifique `API_URL` e se a API está no ar.

## Entrega no Teams

1. Link do repositório público no GitHub.
2. Link da API publicada em `workers.dev`.
3. (Opcional) Link do front-end em `pages.dev`.
