# Poker Manager --- Status do projeto

Última atualização: 2026-12-07

## Etapa atual

**Etapa 2 --- Motor de poker.** Concluída (núcleo).
Próxima: completar regras restantes do motor (ausente, correções) ou
modelagem Supabase.

## Histórico de etapas

### Etapa 2 --- Motor de poker (concluída, núcleo)

**Implementado** em `src/features/poker-engine/` (TypeScript puro, sem
React, Supabase ou relógio; roda igual no navegador e em Edge Function):

-   `applyAction(state, action)` puro → `{ ok, state, events }` ou
    `{ ok: false, error }` com código tipado (`EngineErrorCode`). Nunca
    altera o estado recebido.
-   Estados explícitos: torneio (`setup → running ⇄ paused →
    awaiting-confirmation → finished`), mão (`betting → showdown →
    complete`), rua (`preflop → flop → turn → river`), jogador
    (`active`/`eliminated`) e assento na mão (`in`/`folded`/`all-in`).
-   Blinds (inclusive curtos, com valor a pagar = BB cheio), botão móvel
    simplificado, heads-up e transição para heads-up sem BB duplo.
-   Check/Call/Bet/Raise/Fold/All-in com "aumentar para", raise mínimo,
    unidade mínima de ficha, raise incompleto (all-in curto não reabre;
    all-ins somados reabrem), aposta não paga devolvida.
-   Contribuição na rodada × na mão; pote principal e side pots;
    vencedores por pote confirmados pelo organizador; split pot com
    fichas ímpares a partir da esquerda do botão; vitória sem showdown
    quando todos desistem; runout direto ao showdown.
-   Eliminação e classificação (desempate por stack no início da mão);
    vencedor exige `CONFIRM_FINISH`.
-   Pausa bloqueia ações; troca de nível vale na mão seguinte.
-   Autorização: jogador só age por si; comandos administrativos só do
    organizador; ação do organizador por jogador marcada
    (`byOrganizer`).
-   `expectedVersion` opcional: rejeita reenvio e ações concorrentes
    sobre versão antiga (`STALE_STATE`).
-   Seletores: `getLegalActions`, `getLivePots`, `countChips`.

**Arquivos**: `types.ts`, `engine.ts`, `betting.ts`, `hand.ts`,
`pots.ts`, `seating.ts`, `selectors.ts`, `errors.ts`, `index.ts` e
`__tests__/` (helpers + 5 suítes).

**Testes executados**

-   `npm test`: 6 arquivos, 143 testes, todos passaram (139 do motor).
-   Simulação de conservação: 60 torneios aleatórios (2--10 jogadores,
    unidades 1/5/25, stacks distintos), verificando a cada ação: total
    de fichas constante, valores inteiros e não negativos, soma dos
    potes = contribuições, nenhum BB em duas mãos seguidas e nenhuma
    ação legal rejeitada. Uma verificação avulsa confirmou que a
    simulação exercita side pots, raises incompletos, devoluções,
    splits, runouts e eliminações; os 60 torneios terminaram.
-   `npm run lint` e `npm run build`: sem erros.

**Decisões técnicas**

-   Validação de regra retorna erro tipado; violação de invariante
    interna lança `EngineInvariantError` (indica bug).
-   Imutabilidade por `structuredClone` do estado a cada ação
    (simples; otimizar só se medir problema).
-   Sorteio do botão inicial fica fora do motor (motor é
    determinístico); o chamador informa `buttonPlayerId`.
-   Fold é sempre permitido na vez do jogador, mesmo podendo dar Check.
-   Aumento não é permitido quando nenhum adversário pode responder
    (todos os demais all-in).
-   Resto menor que a unidade num split (all-ins fora da unidade) vai
    para o primeiro vencedor à esquerda do botão.

**Pendente no motor** (regras aprovadas na seção 5, ainda não
implementadas):

-   Jogador ausente (posta blinds e desiste automaticamente) --- 5.6.
-   Correções: anular mão atual e desfazer última ação --- 5.8.
-   Reordenar lugares na preparação.

### Etapa 1 --- Base do projeto (concluída)

**Implementado**

-   Vite 8 + React 19 + TypeScript 6 em modo estrito (inclui
    `noUncheckedIndexedAccess` e `exactOptionalPropertyTypes`).
-   Tailwind CSS 4 com tema escuro e tokens de cor (grafite, verde de
    mesa, dourado de destaque) em `src/styles/index.css`.
-   React Router (rotas `/` e 404) e TanStack Query (mutações sem retry
    automático, para não reenviar ações de jogo).
-   ESLint (typescript-eslint `strictTypeChecked`, react-hooks,
    react-refresh) + Prettier (com plugin Tailwind).
-   Vitest (testes unitários em `src/**/*.test.ts`) e Playwright
    (projetos mobile, tablet e desktop, com Chromium).
-   Alias `@/` → `src/`.
-   Utilitário `src/lib/chips.ts` (validação de fichas como inteiros
    seguros não negativos e formatação pt-BR).
-   Página inicial provisória e página 404.
-   `.env.example`, `.gitignore` (ignora `.env` e `.env.*`), `README.md`.

**Arquivos relevantes**

-   `package.json`, `vite.config.ts`, `playwright.config.ts`,
    `eslint.config.js`, `.prettierrc.json`, `.prettierignore`,
    `tsconfig*.json`, `index.html`, `public/favicon.svg`
-   `src/main.tsx`, `src/app/App.tsx`, `src/app/query-client.ts`,
    `src/pages/HomePage.tsx`, `src/pages/NotFoundPage.tsx`,
    `src/components/shared/PageShell.tsx`, `src/lib/chips.ts`,
    `src/styles/index.css`, `src/vite-env.d.ts`
-   `src/lib/chips.test.ts`, `tests/e2e/home.spec.ts`

**Testes executados**

-   `npm run lint`: sem erros; formatação OK.
-   `npm test`: 1 arquivo, 4 testes, todos passaram.
-   `npm run build`: sucesso (JS 337,6 kB / 106,1 kB gzip).
-   `npm run e2e`: 9 testes (3 cenários × mobile, tablet, desktop),
    todos passaram em Chromium.

**Decisões**

-   Fonte do sistema, sem webfont externa (funciona offline).
-   Playwright roda só em Chromium com viewports de celular, tablet e
    desktop; WebKit (Safari/iPhone) fica para quando houver telas reais.
-   Pastas da estrutura prevista criadas só quando usadas.

**Limitações**

-   Supabase, Dexie, PWA (manifest/service worker), shadcn/ui, React
    Hook Form, Zod e Lucide ainda não instalados: entram quando forem
    necessários.
-   As variáveis do `.env.example` ainda não são lidas pela aplicação.

### Etapa 0 --- Definição de regras (concluída)

-   21 regras ambíguas levantadas e aprovadas; escopo restrito a
    **No-Limit Texas Hold'em**. Registradas no `CLAUDE.md`, seção 5.

## Pendências

-   Criar o projeto Supabase (depende de credenciais do responsável).
-   Link do Figma e configuração do MCP do Figma, quando houver design.
-   Testes e2e em WebKit para validar Safari/iPhone.

## Riscos e pontos de atenção

-   **Motor de poker**: parte mais crítica; precisa de cobertura extensa
    antes de qualquer integração com UI ou banco.
-   **Motor compartilhado**: o mesmo código precisa rodar no navegador e
    em Edge Functions (Deno); manter o motor sem dependências externas.
-   **Offline**: há uma pequena janela de corrida entre a perda de
    conexão do administrador e o bloqueio dos jogadores no servidor;
    tratada pela detecção de conflito e recuperação manual.
-   **Relógio de blinds offline**: depende do relógio do dispositivo
    administrativo.

## Próxima etapa sugerida

1.  Completar o motor: jogador ausente, anular mão e desfazer última
    ação (seção 5.6 e 5.8), com testes.
2.  Modelar o banco no Supabase (eventos imutáveis + snapshot do estado)
    e a função de servidor que aplica `applyAction` de forma atômica.
