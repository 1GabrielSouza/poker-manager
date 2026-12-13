# Poker Manager

Aplicação web (PWA) para gerenciar torneios presenciais de **No-Limit Texas
Hold'em**: as cartas e fichas físicas continuam na mesa, e o aplicativo
registra ações, apostas, stacks e resultados.

As regras de produto e de jogo estão em [`CLAUDE.md`](CLAUDE.md) e o andamento
em [`PROJECT_STATUS.md`](PROJECT_STATUS.md).

## Requisitos

- Node.js 22 ou superior
- npm 10 ou superior

## Instalação

```bash
npm install
cp .env.example .env.local   # preencha com os dados do Supabase
```

Use em `VITE_SUPABASE_URL` a URL base do projeto (Project Settings → API) e em
`VITE_SUPABASE_ANON_KEY` a chave **pública** (publishable/anon). Nunca coloque a
chave `service_role` ou `sb_secret_` em variáveis `VITE_*`: o cliente
(`src/lib/supabase.ts`) se recusa a iniciar se detectar uma chave secreta.

## Executar localmente

```bash
npm run dev
```

A aplicação abre em http://localhost:5173.

## Scripts

| Comando                    | O que faz                                                   |
| -------------------------- | ----------------------------------------------------------- |
| `npm run dev`              | Servidor de desenvolvimento com recarga automática          |
| `npm run build`            | Checagem de tipos (`tsc -b`) e build de produção em `dist/` |
| `npm run preview`          | Serve o build de produção localmente                        |
| `npm run lint`             | ESLint e verificação de formatação do Prettier              |
| `npm run format`           | Formata o código com Prettier                               |
| `npm run typecheck`        | Apenas a checagem de tipos                                  |
| `npm test`                 | Testes unitários (Vitest), execução única                   |
| `npm run test:watch`       | Testes unitários em modo observação                         |
| `npm run e2e:install`      | Baixa o navegador Chromium usado pelo Playwright (uma vez)  |
| `npm run e2e`              | Testes end-to-end (Playwright) em mobile, tablet e desktop  |
| `npm run db:link`          | Vincula a CLI ao projeto Supabase (uma vez)                 |
| `npm run db:push`          | Aplica as migrations no projeto Supabase                    |
| `npm run functions:check`  | Type-check das Edge Functions no Deno                       |
| `npm run functions:deploy` | Publica as Edge Functions (sem Docker)                      |

O `npm run e2e` gera o build no modo `e2e` e sobe dois servidores: o app
(`preview`, porta 4173) e um **Supabase falso** local (porta 54399) com as
migrations, a RLS e as Edge Functions reais sobre PGlite. Os testes nunca
acessam o projeto Supabase real. Conta de organizador dos testes:
`tests/e2e/fake-supabase/accounts.ts`.

Para usar o app de verdade localmente (`npm run dev`), o `.env.local` precisa
apontar para o seu projeto Supabase, com as migrations aplicadas e as funções
publicadas.

## Supabase (banco e Edge Functions)

A Supabase CLI já vem como dependência de desenvolvimento (`npx supabase`).

### Configuração inicial (uma vez)

1. No painel do Supabase, em **Authentication → Sign In / Providers**, ative
   **Allow anonymous sign-ins** (os jogadores entram com sessão anônima).
2. Faça login e vincule o projeto (o `<ref>` é o subdomínio de
   `VITE_SUPABASE_URL`; a senha do banco é pedida no terminal):

   ```bash
   npx supabase login
   npm run db:link -- --project-ref <ref>
   ```

### Publicar mudanças

```bash
npm run db:push            # aplica supabase/migrations no banco remoto
npm run functions:check    # type-check das Edge Functions no Deno
npm run functions:deploy   # publica as Edge Functions (sem Docker)
```

Edge Functions (`supabase/functions`):

| Função              | Quem chama               | O que faz                                                                               |
| ------------------- | ------------------------ | --------------------------------------------------------------------------------------- |
| `create-tournament` | organizador (com conta)  | Cria o torneio e devolve o token do QR Code (guardado só como hash)                     |
| `join-tournament`   | jogador (sessão anônima) | Valida o token, lista participantes e vincula o dispositivo a um participante           |
| `apply-action`      | organizador ou jogador   | Valida, roda o motor de poker e grava ação, eventos e estado numa transação             |
| `admin-device`      | organizador              | Registra o dispositivo administrativo, recebe a pulsação e faz a transferência auditada |
| `manage-entry`      | organizador              | Libera o vínculo de um jogador ("trocar dispositivo") e gera um novo QR de entrada      |

A lógica de cada função fica em `supabase/functions/_shared` (testável no
Vitest); os arquivos `index.ts` são apenas a casca Deno.

### Segurança

- O navegador usa somente a chave pública e só lê dados (RLS).
- Toda escrita passa pelas Edge Functions, que usam a chave `service_role`
  fornecida automaticamente pelo runtime do Supabase. Ela **nunca** vai para
  variáveis `VITE_*`; o app recusa iniciar se detectar uma chave secreta.
- As tabelas de histórico são append-only.

### Testes sem Docker

Os testes de `supabase/tests` rodam no `npm test` em um Postgres embutido
(PGlite) com um stub mínimo do Supabase (`supabase/tests/supabase-stub.sql`):
cobrem migrations, RLS e as Edge Functions contra o banco.

## Estrutura

```text
src/
├── app/                # Composição da aplicação: providers e rotas
├── components/shared/  # Componentes reutilizáveis
├── features/
│   └── poker-engine/   # Motor de poker em TypeScript puro (sem UI/banco)
├── lib/                # Utilitários sem dependência de UI
├── pages/              # Telas ligadas às rotas
└── styles/             # Tema (Tailwind) e estilos globais
tests/e2e/              # Testes Playwright
tests/unit/             # Testes que leem arquivos-fonte (ex.: contraste do tema)
supabase/
├── config.jsonc        # Configuração da Supabase CLI
├── functions/          # Edge Functions (_shared = lógica testável)
├── migrations/         # Esquema, RLS, gatilhos e funções de commit
└── tests/              # Testes de migrations e funções (PGlite)
```

Novas pastas da estrutura prevista em `CLAUDE.md` (seção 7) serão criadas
conforme forem necessárias.

## Stack

React 19, TypeScript (strict), Vite, Tailwind CSS 4, React Router, TanStack
Query, ESLint, Prettier, Vitest e Playwright. Supabase, Dexie e PWA entram nas
próximas etapas.
