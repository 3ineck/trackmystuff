# Tempore

A personal productivity web app: time tracking, calendar, todos, notes, and planning in one place. Log in with Discord, then:

- Start/pause/stop tagged timers to track how you spend your time.
- Add calendar events (with recurrence) and mark occurrences complete.
- Keep a todo list with due dates, favorites, and an archive.
- Jot down quick notes.
- Group plan items into plan groups with optional date ranges.
- Opt in to a Discord bot that posts a daily summary of today's events, timed todos, and dated plan items — and exposes slash commands for the same.

Everything is saved to PostgreSQL.

## Stack

- **Frontend**: Vite + React + TypeScript + Tailwind CSS + Framer Motion
- **Backend**: Node + TypeScript + Express + Prisma
- **Bot**: Node + TypeScript + discord.js (slash commands + daily notification cron)
- **Database**: PostgreSQL 16
- **Auth**: Discord OAuth2
- **Local dev**: Docker Compose (four services: `db`, `backend`, `frontend`, `bot`)

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine + Compose v2)
- A Discord application (free) — see the next section

## Discord OAuth setup (one-time, ~2 minutes)

1. Go to <https://discord.com/developers/applications> and click **New Application**.
2. In the sidebar open **OAuth2**.
3. Under **Redirects** add: `http://localhost:4000/auth/callback`
4. Copy the **Client ID** and **Client Secret**.
5. You'll paste these into `.env` in the next step.

## Quick start

```bash
git clone <this-repo>
cd tempore
cp .env.example .env
# Open .env and fill in DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, and a strong SESSION_SECRET
docker compose up --build
```

Then open <http://localhost:5173>.

## Project structure

```
tempore/
├── docker-compose.yml
├── .env.example
├── frontend/    Vite + React + Tailwind + Framer Motion
├── backend/     Express + Prisma, /auth /tags /sessions /todos /events /notes /planGroups /planItems /notifications /bot
└── bot/         discord.js slash-command bot + daily notification cron
```

## Common commands

```bash
# Tail logs for a service
docker compose logs -f backend

# Open Prisma Studio (GUI for the DB) at http://localhost:5555
docker compose exec backend npx prisma studio

# Create a new migration after editing prisma/schema.prisma
docker compose exec backend npx prisma migrate dev --name <change-description>

# Reset everything (DROPS THE DATABASE)
docker compose down -v
```

## API do calendário

A API `/api/v1/calendar/events` vem desativada. Para habilitá-la na VPS,
entre no Tempore com a conta Discord que a integração deve usar e gere um
token aleatório de 32 bytes com seu hash SHA-256 em um terminal privado:

```bash
node -e 'const c = require("node:crypto"); const token = c.randomBytes(32).toString("hex"); console.log("Token:", token); console.log("SHA-256:", c.createHash("sha256").update(token).digest("hex"));'
```

No `.env` da VPS, preencha `CALENDAR_API_TOKEN_SHA256` com o hash e
`CALENDAR_API_DISCORD_USER_ID` com o ID numérico da conta Discord. Recrie
o backend após atualizar o código e as variáveis (`docker compose -f docker-compose.prod.yml up -d --build backend`
na VPS). A conta também deve estar autorizada em `ALLOWED_DISCORD_IDS`.
Guarde o token original no gerenciador de segredos da integração.
Trocar o hash e recriar o backend revoga o token anterior. Remover as duas
variáveis e recriar o backend desativa a API.

Na VPS, encaminhe a rota ao Express pelo proxy HTTPS e restrinja o acesso
direto à porta do backend. Envie o token somente por HTTPS no cabeçalho
`Authorization: Bearer <token>`. [RFC 6750, recomendações de segurança](https://www.rfc-editor.org/rfc/rfc6750#section-5.3).

| Método e caminho relativo à API | Operação |
| --- | --- |
| `GET /` | Lista os eventos da conta em ordem de início. |
| `GET /:id` | Consulta um evento da conta. |
| `POST /` | Cria um evento e retorna `201` com o registro. |
| `PATCH /:id` | Atualiza os campos enviados e retorna o registro atualizado. |

```bash
# Defina CALENDAR_API_TOKEN no ambiente da integração.
EVENTS_URL=https://tempore.exemplo.com/api/v1/calendar/events

curl -fsS "$EVENTS_URL" -H "Authorization: Bearer $CALENDAR_API_TOKEN"

curl -fsS "$EVENTS_URL" -H "Authorization: Bearer $CALENDAR_API_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"title":"Reunião","startsAt":"2027-01-18T13:00:00Z","durationMinutes":30}'

# Substitua ID_DO_EVENTO pelo id retornado pela API.
curl -fsS -X PATCH "$EVENTS_URL/ID_DO_EVENTO" \
  -H "Authorization: Bearer $CALENDAR_API_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"completed":true}'
```

Na criação, envie `title`, `startsAt` (ISO 8601 em UTC, com `Z`) e
`durationMinutes`. Também é possível enviar `description`, `recurrence`
(`NONE`, `DAILY`, `WEEKLY`, `MONTHLY` ou `YEARLY`) e `recurrenceEndsAt`
(UTC ou `null`). Use os mesmos campos no `PATCH` para editar.
Para concluir uma ocorrência de um evento recorrente, use
`{"completedOccurrence":{"date":"2027-01-18","done":true}}` no `PATCH`.
A data segue o dia exibido no calendário. Use `done: false` para reabrir
uma ocorrência ou `completed: false` para reabrir um evento avulso.

A API retorna `401` para token inválido ou ausente, `403` quando a conta
configurada ainda precisa entrar no Tempore ou está fora da lista de acesso,
e `404` para eventos inacessíveis
ou inexistentes. Em caso de `409` por atualizações simultâneas de ocorrências,
repita o `PATCH`.

## API de tarefas

A API `/api/v1/todos` vem desativada. Gere um token próprio usando o comando
da seção do calendário. Configure o hash em `TODOS_API_TOKEN_SHA256` e o ID
da conta Discord em `TODOS_API_DISCORD_USER_ID`, depois recrie o backend.
Envie o token original por HTTPS no cabeçalho `Authorization: Bearer <token>`.
O token de tarefas pode ser revogado ou trocado independentemente do calendário.

| Método e caminho | Operação |
| --- | --- |
| `GET /api/v1/todos` | Lista as tarefas atuais. Use `?view=archived` ou `?view=favorited` para consultar outras listas. |
| `GET /api/v1/todos/:id` | Consulta uma tarefa da conta configurada. |
| `POST /api/v1/todos` | Cria uma tarefa. Envie `title` e, opcionalmente, `description`, `dueAt` (ISO 8601 UTC ou `null`), `dueHasTime` e `favorited`. |
| `PATCH /api/v1/todos/:id` | Edita os campos enviados. Use `{"archived":true}` para finalizar (mover para Arquivados) e `{"archived":false}` para restaurar. |

Para usar com o Hermes, guarde o token de tarefas como `TODOS_API_TOKEN`
no ambiente privado do agente. Indique a URL HTTPS fixa da API e a variável
de ambiente na skill. Mantenha a credencial fora do chat e dos logs.

## API de notas

A API `/api/v1/notes` vem desativada. Gere um token exclusivo usando o comando
da seção do calendário. Configure `NOTES_API_TOKEN_SHA256` com o hash e
`NOTES_API_DISCORD_USER_ID` com o ID da conta Discord, depois recrie o backend.
Envie o token original por HTTPS no cabeçalho `Authorization: Bearer <token>`.

| Método e caminho | Operação |
| --- | --- |
| `GET /api/v1/notes` | Lista as notas da conta, da mais recente à mais antiga pela última atualização. |
| `POST /api/v1/notes` | Cria uma nota e retorna `201`. Envie `title` e, opcionalmente, `content`. |
| `PATCH /api/v1/notes/:id` | Edita `title` ou `content` e retorna a nota atualizada. Use `{"content":null}` para limpar o conteúdo. |
| `DELETE /api/v1/notes/:id` | Exclui permanentemente a nota e retorna `204`. |

No Hermes, guarde o token original como `NOTES_API_TOKEN` no ambiente privado
do agente. Configure a skill para usar a URL HTTPS fixa da API e localizar o
ID da nota pela listagem. Se houver títulos iguais, peça ao usuário para
identificar a nota antes de editar ou excluir.

## API de planejamento

A API `/api/v1/planning` vem desativada. Gere um token exclusivo usando o
comando da seção do calendário. Configure `PLANNING_API_TOKEN_SHA256` com o
hash e `PLANNING_API_DISCORD_USER_ID` com o ID da conta Discord, depois recrie
o backend. Use HTTPS com `Authorization: Bearer <token>`.

| Método e caminho relativo a `/api/v1/planning` | Operação |
| --- | --- |
| `GET /groups` | Lista os grupos da conta com seus itens. |
| `POST /groups` | Cria um grupo com `{"name":"Projetos"}`. |
| `PATCH /groups/:id` | Altera o `name` do grupo. |
| `DELETE /groups/:id` | Exclui permanentemente o grupo e todos os seus itens. |
| `GET /items` | Lista os itens da conta. Use `?groupId=<id>` para filtrar por grupo. |
| `POST /items` | Cria um item. Envie `groupId` e `title`. |
| `PATCH /items/:id` | Atualiza os campos do item. Use `{"done":true}` para concluí-lo. |
| `DELETE /items/:id` | Exclui permanentemente um item. |

Itens aceitam os campos opcionais `description`, `startsAt`, `endsAt`
e `color`. Envie as datas em ISO 8601 UTC e a cor como `#RRGGBB`. Use
`null` para limpar esses campos. A criação retorna `201` com o registro
criado e a exclusão retorna `204`.

No Hermes, guarde o token original como `PLANNING_API_TOKEN` no ambiente
privado do agente. Configure a skill com a URL HTTPS fixa e instrua o agente
a usar a listagem para localizar os IDs. Se houver nomes duplicados, o agente
deve perguntar qual registro usar antes de editar ou excluir.

## License

MIT
