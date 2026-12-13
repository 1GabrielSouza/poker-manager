# Poker Manager --- Status do projeto

Última atualização: 2026-12-08 (etapa 4)

## Etapa atual

**Etapa 4 --- Integração com o projeto Supabase.** Migrations aplicadas e
Edge Functions publicadas no projeto remoto; segurança verificada no banco
real. Falta o teste ponta a ponta com uma conta de organizador.

## Histórico de etapas

### Etapa 4 --- Integração Supabase (publicada)

**Publicação (2026-12-09)**

-   `db push --remote`: 6 migrations aplicadas (5 originais + correção
    `20261209120000_service_role_grants.sql`).
-   `functions deploy --use-api`: `apply-action`, `create-tournament`,
    `join-tournament` publicadas; o bundling aceitou o motor importado
    de `src/`.
-   **Problema encontrado e corrigido**: neste projeto o `service_role`
    não recebe privilégios automáticos em tabelas novas; as funções
    retornavam 500 ao acessar o banco. Corrigido com GRANT explícito e
    mínimo; o stub de testes passou a modelar esse caso (a falha foi
    reproduzida localmente antes da correção).
-   **Verificado no banco real** (consultas `--read-only` e chamadas
    REST com a chave pública): RLS ativa nas 10 tabelas; `anon` sem
    acesso; `authenticated` só SELECT; `tournament_secrets` ilegível;
    funções de escrita negadas a `anon`/`authenticated`
    (`permission denied`); Realtime só nas 4 tabelas públicas.
-   **Funções publicadas verificadas** com sessão anônima: 401 sem
    sessão/token inválido, 405, 400, 403 para anônimo criando torneio,
    404 torneio inexistente, 403 token de entrada inválido, CORS OK.
-   Login anônimo ativado no painel.
-   Efeito colateral dos testes: 4 usuários anônimos de teste criados em
    Authentication → Users (podem ser apagados).

**Ainda não testado no remoto**: fluxo completo com organizador
(criar torneio → entrar por QR → ações), pois exige conta confirmada.

#### Histórico da etapa (antes da publicação)

**Situação do projeto remoto** (verificada via API REST com a chave
pública em 2026-12-08): conexão OK; **migrations não aplicadas**
(`tournaments` inexistente); **login anônimo desativado** (necessário
para jogadores, 5.8).

**Implementado**

-   `@supabase/supabase-js` e cliente do navegador
    (`src/lib/supabase.ts`) com validação de ambiente
    (`src/lib/env.ts`): normaliza URL com `/rest/v1`, recusa chaves
    secretas (`sb_secret_`, JWT `service_role`).
-   Supabase CLI (`supabase` 3.5, dev) e `supabase/config.jsonc`
    (`supabase init`): site URL `localhost:5173`, login anônimo ativo,
    senha mínima 8, `verify_jwt = false` nas funções.
-   Edge Functions `create-tournament`, `join-tournament`,
    `apply-action` com lógica em `supabase/functions/_shared`:
    validação de entrada, autoria derivada da sessão, idempotência,
    bloqueio de jogadores com mesa offline (pulsação > 10 s, quando há
    dispositivo admin registrado), versão esperada, motor e commit.
    Token do QR: 32 bytes aleatórios, só o SHA-256 é salvo; comparação
    em tempo constante.
-   Motor de poker com imports `.ts` (compatível com Deno).
-   Scripts `db:link`, `db:push`, `functions:check`,
    `functions:deploy`.
-   `.env.example` restaurado (estava vazio).

**Testes executados**

-   `npm test`: 9 arquivos, 217 testes passaram, incluindo
    `supabase/tests/functions.test.ts` (fluxo completo das três funções
    contra o banco PGlite com as migrations reais) e `src/lib/env.test.ts`.
-   `npm run functions:check` (`deno check`, Deno 2.9): as três funções
    compilam, incluindo o motor importado de `src/` e `npm:@supabase/supabase-js`.
-   `npm run lint` e `npm run build`: sem erros.
-   **Não testado**: execução real no projeto remoto (depende de
    `db:push` e `functions:deploy`).

**Pendente (ação do responsável)**

1.  Ativar **Allow anonymous sign-ins** no painel (Authentication →
    Sign In / Providers).
2.  `npx supabase login` e `npm run db:link -- --project-ref <ref>`.
3.  Depois: `npm run db:push` e `npm run functions:deploy`.

**Limitações**

-   Registro do dispositivo administrativo e pulsação ainda não têm
    função; sem dispositivo registrado, o bloqueio offline não se aplica.
-   O import do motor a partir de `src/` foi validado com `deno check`;
    o bundling no deploy (`--use-api`) só será confirmado no primeiro
    `functions:deploy`.
-   Nenhuma tela usa o Supabase ainda.

### Etapa 3 --- Migrations do Supabase (concluída)

**Implementado** em `supabase/migrations/`:

-   `20261208120000_core_schema.sql`: enums e tabelas `tournaments`
    (snapshot do motor, versão, sequência), `blind_levels`, `players`,
    `player_devices`, `admin_devices`, `tournament_secrets` (hash do
    token do QR), `hands`, `tournament_actions` e `tournament_events`
    (append-only), `admin_adjustments` (autor, motivo, referência).
    Fichas em `bigint` com `CHECK >= 0`; FKs compostas garantem mesmo
    torneio.
-   `20261208120100_integrity_triggers.sql`: append-only (bloqueia
    UPDATE/DELETE/TRUNCATE para todos os papéis), níveis de blind
    múltiplos da unidade e imutáveis após o início, remoção de jogador
    só em `setup`, `updated_at`.
-   `20261208120200_rls_policies.sql`: RLS em todas as tabelas;
    `anon` sem acesso; `authenticated` só SELECT; organizador vê o que
    é seu; jogador vinculado vê mesa, jogadores, mãos, o próprio
    vínculo, eventos gerais e da mão atual (todo o histórico e ajustes
    após o encerramento); `tournament_secrets` sem política.
-   `20261208120300_commit_functions.sql`: `create_tournament` e
    `commit_tournament_action` (somente `service_role`): idempotência
    por UUID, trava do torneio, concorrência otimista por versão,
    sequência, projeções, eventos, snapshot e ajuste em uma transação;
    valida autoria (jogador vinculado / organizador dono).
-   `20261208120400_realtime.sql`: publica `tournaments`, `players`,
    `hands`, `tournament_events`.

**Testes executados**

-   `supabase/tests/migrations.test.ts`: 50 testes passaram em Postgres
    real (PGlite 0.6) com stub do ambiente Supabase; estados gerados
    pelo motor de poker. Cobrem projeções, idempotência, versão
    desatualizada, autoria, ajustes, append-only (inclusive
    `service_role`), gatilhos, RLS por papel e publicação do Realtime.
-   Mutação de controle: afrouxar a política de `tournament_actions`
    faz o teste do jogador falhar (arquivo restaurado em seguida).
-   `npm run lint`, `npm test` (7 arquivos, 193 testes) e
    `npm run build`: sem erros.

**Decisões**

-   Escrita somente via funções `service_role` (evita que o cliente
    grave estado fabricado sem passar pelo motor).
-   PGlite como dependência de desenvolvimento para testar SQL sem
    Docker.
-   `create_tournament` é `SECURITY DEFINER` apenas para consultar
    `auth.users.is_anonymous`; `EXECUTE` restrito ao `service_role`.

**Limitações**

-   O stub não reproduz todo o Supabase (ex.: `auth.uid()` real lê o
    JWT; papéis e grants de `auth.users` podem diferir). Validar com
    `supabase db push` num projeto real antes de considerar pronto para
    produção.
-   Edge Functions (criar torneio, aplicar ação, entrada por QR,
    pulsação/dispositivo admin) ainda não existem.
-   Status offline para jogadores (pulsação do admin) ainda não é
    exposto; `admin_devices` é visível só ao organizador.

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

1.  Validar o fluxo completo no projeto real com uma conta de
    organizador (criar torneio, entrar por QR, aplicar ações).
2.  Função de registro/transferência do dispositivo admin e pulsação.
3.  Telas: login do organizador, criação de torneio, entrada por QR.
4.  Completar o motor: jogador ausente, anular mão, desfazer ação.
