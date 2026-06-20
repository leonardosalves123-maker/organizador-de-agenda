# Organizador de Agenda Jurídica

Aplicação web para advogados transformarem a agenda bruta (PDF, manual) num **plano diário executável**, respeitando capacidade líquida real, restrições semanais e perfil de energia das tarefas.

---

## Setup rápido (Windows / PowerShell)

Tudo o que é necessário é **gratuito e open-source**. Você precisa de:

- **Node.js 20+** — https://nodejs.org/ (LTS)
- **Docker Desktop** — https://www.docker.com/products/docker-desktop/ (free for personal use)
  - Alternativa sem Docker: instale **PostgreSQL 14+** local e ajuste `DATABASE_URL` no `.env`

Depois disso, no terminal dentro da pasta do projeto:

```powershell
# 1. Copie o env de exemplo
Copy-Item .env.example .env

# 2. Suba o Postgres em background (via Docker)
docker compose up -d

# 3. Instale as dependências do Node
npm install

# 4. Crie o schema no banco + gere o Prisma client + crie usuário default
npm run db:setup

# 5. Suba o servidor de desenvolvimento
npm run dev
```

Abra **http://localhost:3000** no navegador.

### Credenciais default (para testar imediatamente)

| Campo  | Valor       |
| ------ | ----------- |
| E-mail | `admin@local` |
| Senha  | `admin123`  |

Você também pode criar uma nova conta em `/registrar`.

---

## Roteiro de teste (5 minutos)

1. **Login** com `admin@local` / `admin123`
2. **Configurações** — defina seu expediente (ex: 08:00–18:00), almoço 12:00–13:00, buffer de 60min, e configure as restrições por dia da semana (ex: quarta proíbe "Análise")
3. **Tarefas → Nova tarefa** — cadastre umas 5–10 manualmente, com estimativas variadas. Inclua pelo menos uma com prazo
4. **Tarefas → Importar PDF** (opcional) — teste com um relatório do Astrea/Projuris; o sistema vai sugerir categorias e datas
5. **Plano → Gerar plano** — define um horizonte de 7 dias e clica em "Gerar"
6. Alterna entre as visões **Cards** e **Timeline**
7. **Pinar** uma tarefa pelo ícone 📌 e regerar — o horário daquela tarefa é preservado
8. **Exportar** — clica em DOCX, HTML ou Texto no rodapé dos controles
9. Marca tarefas como **concluídas** com um clique no checkbox

---

## O que o app faz

### Domínio

- **Capacidade líquida** = expediente bruto − almoço − intervalos − buffer (minutos reservados para intercorrências)
- **5 categorias** com perfil de energia:
  - `ANALISE` / `PRAZO` / `URGENTE` → alta concentração, preferem **manhã**
  - `ROTINA` → admin, prefere **tarde**
  - `BLOQUEADO` → reuniões/compromissos fixos
- **Restrições por dia da semana**: cada dia pode estar (a) desabilitado, (b) ter horário próprio, (c) proibir categorias específicas, (d) ter anotação livre
- **Tarefas fixas** (`fixedSlot`): pinadas pelo usuário com horário específico, não são realocadas automaticamente

### Motor de distribuição ([src/lib/scheduler.ts](src/lib/scheduler.ts))

Função pura. Para cada dia do horizonte:

1. Constrói **janelas** = expediente menos almoço menos intervalos
2. **Capacidade** = janelas − buffer
3. Reserva slots de tarefas pinadas (corta as janelas em torno do slot)
4. Ordena tarefas por **(deadline asc, prioridade de categoria, duração desc)** — first-fit-decreasing
5. Para cada tarefa, encontra a primeira janela compatível (com preferência manhã/tarde por perfil de energia)
6. Pula dias desabilitados ou com categoria proibida
7. Devolve `unscheduled` com motivo: `deadline` / `categoria-proibida` / `sem-capacidade` / `sem-janela`

### Importador de PDF ([src/lib/pdf-parser.ts](src/lib/pdf-parser.ts))

Heurísticas para vocabulário jurídico brasileiro:

| Categoria | Disparada por |
| --- | --- |
| URGENTE  | urgente, urgência, prioridade máxima, imediato |
| PRAZO    | prazo, intimação, citação, audiência, recurso, vencimento, publicação, trânsito em julgado, embargos, contestar, impugnar, manifeste |
| ANALISE  | análise, parecer, estudo, minuta, petição, elaborar, redigir, avaliar, revisar |
| BLOQUEADO | reunião, atendimento, cliente, despacho presencial, audiência presencial |
| ROTINA   | fallback |

Extração de prazo: detecta `DD/MM/YYYY` ou `DD/MM/YY` ou `DD-MM-YYYY` na linha.

### Exportação

`GET /api/plano/export?format=docx|html|text&from=YYYY-MM-DD&dias=N`

- **DOCX** — Word com tabelas, badges coloridas, marcação 📌
- **HTML** — standalone com CSS inline, pronto para imprimir
- **Texto** — relatório ASCII para colar em e-mail

---

## Estrutura

```
docker-compose.yml      # Postgres para desenvolvimento
prisma/
  schema.prisma         # Modelo de dados
  seed.ts               # Cria usuário admin@local / admin123
src/
  app/
    layout.tsx
    page.tsx            # Redirect para /tarefas
    login/, registrar/  # Telas de autenticação
    api/
      auth/[...nextauth]/route.ts
      plano/export/route.ts   # Endpoint de exportação
    configuracoes/      # Parâmetros pessoais
    tarefas/            # CRUD + importação de PDF
    plano/              # Cards + Timeline + actions
  components/
    ui/                 # Primitivos (Button, Input, Label, Card, Select, Textarea, Badge)
    nav.tsx + nav-links.tsx   # Navegação + logout
    config-form.tsx
    task-form.tsx, task-row.tsx
    pdf-import.tsx
    plan-controls.tsx
    plan-day-card.tsx
    plan-timeline.tsx
    login-form.tsx, register-form.tsx
  lib/
    auth.ts             # NextAuth v5 (credenciais + JWT)
    db.ts               # Prisma client singleton
    utils.ts            # cn + helpers de horário
    user.ts             # getCurrentUser via sessão
    categories.ts
    pdf-parser.ts
    scheduler.ts        # Motor (puro, testado)
    plan-preview.ts
    exporters/          # text/html/docx exporters
  middleware.ts         # Protege rotas (redireciona para /login)
  types/next-auth.d.ts  # Augmentação de tipos da sessão
tests/
  scheduler.test.ts     # 13 cenários
  pdf-parser.test.ts    # 8 cenários
  exporters.test.ts     # 5 cenários
```

---

## Comandos úteis

```powershell
# Postgres
docker compose up -d        # sobe o banco
docker compose down         # para o banco
docker compose down -v      # APAGA TODOS OS DADOS (volume incluído)

# Banco
npm run db:setup            # push schema + generate client + seed
npm run db:push             # só aplica o schema
npm run db:studio           # abre Prisma Studio (interface visual do banco)

# Dev
npm run dev                 # Next.js dev server
npm run build               # build de produção
npm run lint                # ESLint

# Testes
npm test                    # roda uma vez
npm run test:watch          # modo watch
```

---

## Troubleshooting

**"Cannot connect to database"**
→ `docker compose ps` deve listar `organizador-agenda-db` como `(healthy)`. Se não, `docker compose up -d` de novo.

**"Module '@prisma/client' not found"**
→ Rode `npm run db:generate` (ou `npm run db:setup`) para gerar o cliente.

**"Não autenticado" em qualquer rota**
→ Acesse `/login` e entre com `admin@local` / `admin123`, ou registre uma conta nova em `/registrar`.

**O PDF não foi reconhecido**
→ Pode ser um PDF escaneado (imagem, sem texto). Cadastre manualmente nesse caso.

**Quero apagar tudo e começar do zero**
→ `docker compose down -v` apaga o volume do Postgres. Depois `npm run db:setup` recria.

---

## O que ainda não foi feito

- Drag-and-drop para reorganizar tarefas no plano
- Parsing de linguagem natural ("preciso finalizar análise do João até sexta, estimo 3h") — exigiria API paga
- Suporte multi-dispositivo (sincronização entre clientes)
- Notificações de prazo

---

## Stack

Tudo MIT/open-source. Custo de hospedagem local: zero.

- **Next.js 14** (App Router) + **TypeScript** + **Tailwind CSS**
- **Prisma** + **PostgreSQL**
- **NextAuth v5** (credenciais + JWT)
- **pdf-parse** (extração de texto de PDF)
- **docx** (geração de DOCX)
- **Zod** (validação de schemas)
- **Vitest** (testes)
- **Lucide** (ícones)
