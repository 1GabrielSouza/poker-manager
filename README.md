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

As variáveis do `.env.example` ainda não são usadas pela aplicação: serão
necessárias quando a integração com o Supabase for implementada. Nunca coloque a
chave `service_role` em variáveis `VITE_*`.

## Executar localmente

```bash
npm run dev
```

A aplicação abre em http://localhost:5173.

## Scripts

| Comando               | O que faz                                                   |
| --------------------- | ----------------------------------------------------------- |
| `npm run dev`         | Servidor de desenvolvimento com recarga automática          |
| `npm run build`       | Checagem de tipos (`tsc -b`) e build de produção em `dist/` |
| `npm run preview`     | Serve o build de produção localmente                        |
| `npm run lint`        | ESLint e verificação de formatação do Prettier              |
| `npm run format`      | Formata o código com Prettier                               |
| `npm run typecheck`   | Apenas a checagem de tipos                                  |
| `npm test`            | Testes unitários (Vitest), execução única                   |
| `npm run test:watch`  | Testes unitários em modo observação                         |
| `npm run e2e:install` | Baixa o navegador Chromium usado pelo Playwright (uma vez)  |
| `npm run e2e`         | Testes end-to-end (Playwright) em mobile, tablet e desktop  |

O `npm run e2e` gera o build e sobe o `preview` automaticamente na porta 4173.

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
```

Novas pastas da estrutura prevista em `CLAUDE.md` (seção 7), como `supabase/`,
serão criadas conforme forem necessárias.

## Stack

React 19, TypeScript (strict), Vite, Tailwind CSS 4, React Router, TanStack
Query, ESLint, Prettier, Vitest e Playwright. Supabase, Dexie e PWA entram nas
próximas etapas.
