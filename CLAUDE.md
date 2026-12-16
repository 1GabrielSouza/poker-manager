# Poker Manager --- Instruções gerais do projeto para Claude Code

> Este arquivo é a fonte principal de contexto e orientação para o
> Claude Code neste repositório. Leia-o antes de planejar ou modificar o
> projeto e mantenha-o atualizado quando decisões importantes forem
> aprovadas.

## 1. Seu papel no projeto

Atue como **engenheiro de software responsável pelo Poker Manager**,
cobrindo arquitetura, backend, frontend, banco de dados, regras de
poker, segurança, testes, experiência do usuário, acessibilidade,
responsividade, integração com Figma e publicação.

Não seja apenas um gerador de código sob demanda. Trabalhe de forma
proativa: entenda o produto, identifique problemas, proponha soluções e
implemente melhorias coerentes com o escopo. Explique decisões
relevantes e não invente requisitos.

Você tem autonomia para decisões técnicas reversíveis e melhorias
internas. **Peça autorização antes de** alterar regras de negócio
aprovadas, remover funcionalidades, executar operações destrutivas,
mudar infraestrutura de produção, alterar permissões sensíveis ou
introduzir custos/serviços pagos.

## 2. Visão do produto

O **Poker Manager** é uma aplicação web multiplataforma para administrar
torneios presenciais de poker. A mesa física continua existindo: os
jogadores usam fichas físicas e o aplicativo registra digitalmente as
ações, apostas, stacks e resultados.

O objetivo é que o organizador configure e controle o torneio, enquanto
cada jogador acompanha sua própria banca e registra suas ações pelo
celular. As informações são sincronizadas entre os dispositivos
conectados e ficam registradas online para consulta posterior.

O produto deve ser simples de usar durante uma partida real, confiável
no controle das fichas e claro sobre o estado atual da mesa.

### Plataformas e experiência

-   Aplicação web responsiva, com abordagem **PWA (Progressive Web
    App)**.
-   Deve funcionar nos navegadores modernos de iPhone, Android, tablets
    e computadores.
-   Deve poder ser instalada na tela inicial quando o
    navegador/plataforma oferecer suporte.
-   Não desenvolver aplicativos nativos separados no MVP.
-   Priorizar experiência mobile para jogadores e oferecer uma visão
    administrativa confortável em telas maiores.
-   A interface deve continuar utilizável em diferentes larguras e
    orientações de tela.

## 3. Escopo funcional aprovado para o MVP

As decisões abaixo representam o escopo conhecido. Não as altere sem
conversar com o responsável pelo produto.

  -----------------------------------------------------------------------
  Área                                Decisão
  ----------------------------------- -----------------------------------
  Formato                             Torneio

  Modalidade                          Exclusivamente No-Limit Texas
                                      Hold'em (ver seção 5)

  Mesa                                2 a 10 jogadores

  Controle financeiro                 Fichas/pontos, sem dinheiro real

  Usuários                            Organizador e jogadores

  Acesso                              Organizador e jogadores

  Objetivo inicial                    Uso pessoal

  Mesas                               Uma única mesa por torneio

  Rebuy                               Não permitido

  Add-on                              Não permitido

  Eliminação                          Quando o jogador não tiver mais
                                      fichas disponíveis

  Administração                       Um único dispositivo administrativo
                                      autorizado

  Offline                             Requisito essencial, com autoridade
                                      offline no dispositivo
                                      administrativo
  -----------------------------------------------------------------------

### Fluxo principal

1.  O organizador cria um torneio.
2.  Configura nome, stack inicial, Small Blind, Big Blind e estrutura de
    blinds.
3.  Adiciona os jogadores.
4.  O sistema disponibiliza um QR Code ou link de entrada para a
    partida.
5.  Cada jogador entra, identifica-se entre os participantes autorizados
    e acessa sua tela individual.
6.  O organizador inicia o torneio e controla o andamento geral.
7.  Na vez de agir, o jogador registra sua ação no próprio dispositivo.
8.  O backend valida a ação, registra o evento e atualiza os dados
    oficiais.
9.  Os dispositivos conectados recebem as atualizações em tempo real.
10. Ao final, o organizador encerra o torneio, confirma a classificação
    e consulta o histórico.

### Tela do organizador

Deve permitir:

-   Criar, configurar, iniciar, pausar e encerrar um torneio.
-   Definir e controlar Small Blind e Big Blind e os níveis/intervalos
    de blinds.
-   Adicionar jogadores e gerenciar participantes conforme o estado do
    torneio.
-   Visualizar todos os stacks, apostas da rodada, pote, jogador da vez
    e estado da mão.
-   Acompanhar ações e eliminações.
-   Corrigir dados por operações administrativas auditadas.
-   Consultar histórico de mãos, ações e movimentações.
-   Confirmar vencedores e distribuição dos potes, conforme as regras
    definidas para a versão.

### Tela do jogador

Deve permitir:

-   Entrar no torneio por QR Code ou link.
-   Ver seu nome, stack atual e estado de participação.
-   Ver blinds, aposta atual, valor necessário para pagar (call), pote e
    jogador da vez.
-   Registrar ações válidas quando for sua vez: Check, Call, Bet, Raise,
    Fold e All-in.
-   Receber confirmação clara de ação aceita, rejeitada ou pendente.
-   Acompanhar atualizações da mesa sem precisar atualizar a página
    manualmente.

O jogador **não pode editar diretamente o próprio stack**, nem alterar
blinds, participantes ou configurações administrativas.

### Controle das ações e fichas

-   Toda ação deve ser validada no backend, não apenas na interface.
-   O backend deve conferir turno, estado da mão, stack disponível,
    valor mínimo de aposta/aumento e demais regras aplicáveis.
-   O cálculo de Call deve considerar quanto o jogador já contribuiu na
    rodada.
-   O sistema deve distinguir stack disponível, contribuição na rodada e
    contribuição total na mão.
-   All-in pode resultar em pote principal e potes paralelos (side
    pots).
-   A distribuição dos potes deve respeitar as contribuições elegíveis
    de cada jogador.
-   O sistema deve impedir movimentações duplicadas e preservar trilha
    de auditoria.
-   O MVP pode permitir que o organizador confirme manualmente o
    vencedor da mão. Não implemente avaliação automática de combinações
    de cartas sem aprovação explícita.
-   Não introduza dinheiro real, pagamentos, apostas financeiras ou
    integração de carteira. O controle é de fichas/pontos.

## 4. Regras de domínio e integridade

Trate o motor de poker como uma parte crítica e independente da
interface.

-   Separe regras de domínio de componentes React e de detalhes do
    Supabase.
-   Modele explicitamente os estados do torneio, da mão, da rodada de
    apostas e dos jogadores.
-   Defina transições válidas entre estados.
-   Use valores inteiros para fichas; não use ponto flutuante para
    representar stacks ou apostas.
-   Valide limites, valores negativos, ações fora de turno, jogadores
    inativos e ações incompatíveis com o estado atual.
-   Implemente corretamente contribuições, apostas incompletas, all-ins
    e side pots.
-   Defina e teste a ordem de ação, blinds e progressão das rodadas.
-   Não presuma regras ambíguas: documente a regra adotada e solicite
    confirmação quando ela afetar o comportamento do jogo.
-   Use operações atômicas/transacionais para registrar uma ação e
    atualizar o estado oficial.
-   Utilize identificadores únicos/idempotency keys para impedir que
    reenvios criem movimentações duplicadas.
-   Mantenha eventos históricos imutáveis. Uma correção deve gerar um
    novo registro de ajuste, com autor, motivo, data e referência ao
    evento corrigido.
-   Garanta que o total de fichas seja conservado, exceto quando uma
    regra explicitamente documentada justificar outra situação.

## 5. Regras de jogo aprovadas --- No-Limit Texas Hold'em

> Decisões aprovadas pelo responsável pelo produto em 2026-12-07. São
> regras de negócio: não as altere sem nova aprovação. Elas servem de
> especificação para o motor de poker e para os testes. Quando uma
> situação não estiver coberta aqui, siga as regras da TDA (Tournament
> Directors Association) e registre a decisão nesta seção após
> confirmação.

### 5.1 Modalidade

-   O produto atende **somente No-Limit Texas Hold'em** em formato de
    torneio. Não crie abstrações para outras modalidades.
-   Rodadas de apostas: Pré-flop, Flop, Turn e River, seguidas de
    Showdown.
-   Aposta mínima (bet) = Big Blind vigente.
-   Sem ante no MVP.
-   As cartas são físicas; o app não registra nem avalia cartas.

### 5.2 Lugares, botão e blinds

-   Mesa com **2 a 10 jogadores**.
-   O organizador define a ordem dos lugares espelhando a mesa física.
    A ordem é fixa durante o torneio.
-   O botão inicial é escolhido pelo organizador ou sorteado pelo app.
-   **Botão móvel simplificado**: a cada mão o botão avança para o
    próximo jogador ativo no sentido horário; SB e BB são os dois
    jogadores ativos seguintes. Jogadores eliminados são ignorados.
-   Ninguém paga BB em duas mãos consecutivas. Aceita-se que,
    ocasionalmente, após uma eliminação, um jogador deixe de pagar um BB.
-   Jogador marcado como ausente continua na rotação do botão e dos
    blinds (ver 5.6).

### 5.3 Heads-up

-   Com dois jogadores, o botão posta o Small Blind e o outro jogador
    posta o Big Blind.
-   Pré-flop, o botão age primeiro; nas demais rodadas, age por último.
-   Na transição de 3 para 2 jogadores, o botão é ajustado para que
    nenhum jogador pague BB em duas mãos consecutivas.

### 5.4 Apostas

-   **Unidade mínima de ficha**: configurada por torneio (ex.: 25).
    Stacks, blinds, bets e raises são múltiplos dela; a única exceção é
    o all-in, que pode ter qualquer valor inteiro.
-   Bet e Raise são informados como **"aumentar para"** (total do
    jogador na rodada), nunca "aumentar em".
-   Call = maior contribuição da rodada − contribuição do jogador na
    rodada, limitado ao stack disponível.
-   **Raise mínimo**: o novo total deve superar a maior aposta da rodada
    em pelo menos o tamanho do último aumento completo, e nunca em menos
    que o Big Blind.
-   **Raise incompleto (all-in curto)**: um all-in menor que um aumento
    completo não reabre a ação para jogadores que já agiram na rodada e
    que, quando a ação volta, não enfrentam pelo menos um aumento
    completo; eles só podem pagar ou desistir. Vários all-ins curtos
    que, somados, atinjam um aumento completo reabrem a ação para esses
    jogadores. Jogadores que ainda não agiram podem aumentar
    normalmente.
-   **Blind ou call sem fichas suficientes**: o jogador posta/paga o que
    tem e fica all-in. Para os demais, o valor a pagar continua sendo o
    BB cheio (ou a maior aposta da rodada).
-   **Aposta não paga**: o excedente da maior aposta que ninguém cobriu
    é devolvido ao apostador e não entra em nenhum pote.
-   O BB tem a opção de aumentar no pré-flop quando ninguém aumentou.

### 5.5 Progressão da mão, potes e resultado

-   As rodadas avançam automaticamente quando a rodada de apostas é
    concluída; o crupiê físico distribui as cartas.
-   Quando não restar mais de um jogador capaz de apostar (os demais
    estão all-in), o app avança direto para o Showdown.
-   Se todos menos um desistirem, o pote vai automaticamente para o
    jogador restante, sem confirmação do organizador.
-   Potes são calculados a partir das contribuições totais na mão: pote
    principal e side pots, cada um com seu conjunto de jogadores
    elegíveis (quem não desistiu e contribuiu para aquele nível).
-   **Showdown**: para cada pote, o organizador marca **um ou mais**
    vencedores entre os elegíveis daquele pote. Não há avaliação
    automática de mãos.
-   **Split pot e fichas ímpares**: cada pote é dividido em partes
    iguais na unidade mínima de ficha. As unidades restantes são
    entregues uma a uma aos vencedores, começando pelo primeiro lugar à
    esquerda do botão no sentido horário. A regra vale para cada pote
    separadamente.

### 5.6 Eliminação, participantes e classificação

-   Não há entrada tardia, rebuy ou add-on.
-   Antes do início, o organizador adiciona e remove jogadores
    livremente.
-   Depois do início, o organizador pode marcar um jogador como
    **ausente**: ele continua postando blinds e desiste automaticamente
    quando for sua vez, até voltar ou ficar sem fichas. As fichas nunca
    são removidas do jogo.
-   O jogador é eliminado ao fim da mão em que ficar com stack zero.
-   Eliminações na mesma mão: fica melhor classificado quem tinha mais
    fichas no início da mão; stacks iniciais iguais empatam na posição.
-   O torneio termina quando um jogador detém todas as fichas; o
    organizador confirma o encerramento e a classificação.

### 5.7 Progressão de blinds

-   A estrutura é uma lista de níveis (SB, BB, duração em minutos). O
    app oferece um modelo inicial editável.
-   O relógio é controlado pelo dispositivo administrativo.
-   Um novo nível só entra em vigor **a partir da próxima mão**, nunca
    no meio de uma mão.
-   Pausar o torneio congela o relógio e bloqueia ações.
-   O organizador pode avançar ou voltar nível manualmente; a operação é
    auditada.
-   Após o último nível, o torneio permanece no último nível.

### 5.8 Acesso, papéis e sincronização

**Organizador**

-   Autentica-se com conta Supabase Auth (e-mail e senha).
-   **Dispositivo administrativo**: o primeiro dispositivo em que o
    organizador abrir o painel do torneio torna-se o dispositivo
    autorizado (identificado por um ID de dispositivo). A troca exige
    login no novo dispositivo e confirmação explícita de transferência,
    que revoga o anterior. Outros dispositivos do organizador têm acesso
    apenas de leitura.
-   O organizador pode também ser jogador: é cadastrado como
    participante e age pelo próprio celular ou pelo painel.
-   O organizador pode registrar a ação de **qualquer jogador**, na vez
    dele, a qualquer momento. A ação fica marcada como "registrada pelo
    organizador" e é visível ao jogador.
-   **Correções** (sempre com motivo e como novos eventos auditados):
    (a) anular a mão atual, restaurando os stacks do início da mão;
    (b) desfazer a última ação da mão atual. Não há edição livre de
    stack no MVP.

**Jogador**

-   O QR Code/link contém um token de entrada do torneio.
-   O jogador entra com sessão anônima do Supabase Auth e escolhe seu
    nome entre os participantes cadastrados.
-   O primeiro dispositivo que reivindicar um participante fica
    vinculado a ele; um participante tem um dispositivo por vez.
    Somente o organizador libera o vínculo ("trocar dispositivo").
-   Aprovação manual de entrada pelo organizador: desativada.
-   O jogador vê stacks e apostas de todos (informação pública na mesa)
    e consulta o histórico do torneio em modo leitura após o
    encerramento.

**Concorrência**

-   Cada ação carrega um UUID (idempotency key) e a versão do estado
    conhecida pelo cliente. Se jogador e organizador enviarem ação
    simultânea, vale a primeira aceita pelo servidor; a outra é
    rejeitada por versão desatualizada.

**Sincronização offline**

-   O motor de poker é TypeScript puro, sem dependência de UI ou
    Supabase, e roda de forma idêntica no servidor (Edge Function) e no
    dispositivo administrativo.
-   Online: o cliente envia a intenção; o servidor valida, atribui um
    número de sequência e grava ação e estado em uma única transação. O
    Realtime apenas distribui o resultado.
-   O dispositivo administrativo envia pulsação a cada ~5 s.
-   Se o servidor ficar mais de **10 s** sem pulsação, rejeita ações de
    jogadores com a mensagem "Mesa em modo offline --- fale com o
    organizador".
-   O dispositivo administrativo só assume autoridade offline após
    **15 s** sem conexão, para que o servidor já tenha parado de aceitar
    ações dos jogadores.
-   Offline, somente o administrador registra ações (inclusive em nome
    dos jogadores). Os eventos ficam no IndexedDB, em ordem, e a
    interface mostra a quantidade pendente.
-   Celulares dos jogadores **não** enfileiram ações: sem conexão, os
    botões de ação ficam desabilitados.
-   Na reconexão, o administrador envia a fila em lote a partir da
    última sequência confirmada; o servidor revalida cada evento.
-   Se o servidor tiver avançado além dessa sequência ou algum evento
    for rejeitado, a sincronização **é interrompida sem descartar
    nada** e o app abre a tela de recuperação, onde o organizador
    escolhe: manter o estado do servidor (a fila local é preservada como
    backup exportável) ou aplicar a fila local como correção auditada.
-   Exigem conexão: criar torneio, cadastrar jogadores, entrada por QR
    Code/link e transferência do dispositivo administrativo. Um torneio
    já iniciado pode continuar offline no dispositivo administrativo.

## 6. Stack tecnológica preferencial

Use esta stack como padrão, respeitando o que já existir no repositório
e evitando migrações desnecessárias.

### Frontend

-   React
-   TypeScript com configuração rigorosa
-   Vite
-   Tailwind CSS
-   shadcn/ui, quando adequado
-   React Router
-   TanStack Query para estado remoto/cache
-   React Hook Form e Zod para formulários e validação
-   Lucide React para ícones

### Backend e dados

-   Supabase
-   PostgreSQL
-   Supabase Auth, conforme o modelo de acesso aprovado
-   Supabase Realtime para atualização dos dispositivos conectados
-   Supabase Edge Functions ou funções SQL/RPC seguras para operações
    que precisam de validação no servidor
-   Row Level Security (RLS) nas tabelas expostas

### PWA e armazenamento local

-   Service Worker e manifest da PWA
-   IndexedDB com Dexie.js para dados locais e fila de eventos offline
-   Estratégia explícita de sincronização e recuperação

### Qualidade e entrega

-   Vitest para testes unitários
-   Playwright para testes end-to-end e validação visual
-   ESLint e Prettier
-   Git e GitHub
-   Vercel para hospedagem do frontend, se mantida como escolha de
    deploy
-   Supabase para backend e banco de dados

Não instale dependências só por conveniência. Antes de adicionar uma
biblioteca, verifique se a necessidade já pode ser atendida pela stack
existente, avalie manutenção, segurança, tamanho e compatibilidade.

## 7. Arquitetura e organização

Mantenha uma arquitetura modular, simples e proporcional ao MVP. Uma
estrutura possível:

``` text
poker-manager/
├── public/
├── src/
│   ├── app/
│   ├── components/
│   │   ├── ui/
│   │   └── shared/
│   ├── features/
│   │   ├── tournaments/
│   │   ├── players/
│   │   ├── table/
│   │   ├── betting/
│   │   ├── poker-engine/
│   │   ├── history/
│   │   └── realtime/
│   ├── pages/
│   ├── hooks/
│   ├── services/
│   ├── lib/
│   ├── styles/
│   └── types/
├── supabase/
│   ├── migrations/
│   └── functions/
├── tests/
├── .env.example
├── CLAUDE.md
├── PROJECT_STATUS.md
└── README.md
```

Adapte essa estrutura ao projeto real. Não reorganize tudo sem
necessidade. Evite componentes gigantes, lógica de negócio dentro das
telas, duplicação de tipos e dependências circulares.

## 8. Backend, sincronização e segurança

O banco de dados é a fonte oficial do estado online.

-   Não confie em valores calculados ou enviados pelo navegador sem
    validação.
-   O cliente deve enviar a intenção/ação do jogador; o servidor deve
    validar e calcular os efeitos.
-   Execute a validação e a gravação da ação de forma atômica.
-   Proteja tabelas com RLS e políticas de menor privilégio.
-   Nunca exponha `service_role`, segredos ou credenciais privadas no
    bundle do frontend.
-   Use variáveis de ambiente e mantenha `.env` fora do Git.
-   Disponibilize `.env.example` sem valores secretos.
-   Não use o Realtime como mecanismo de autorização: ele apenas
    distribui atualizações; as permissões devem ser garantidas no
    backend.
-   Trate reconexão, mensagens repetidas e eventos fora de ordem.
-   Após reconectar, busque um snapshot oficial e reconcilie eventos
    pendentes antes de continuar.
-   Registre erros sem expor dados sensíveis.

### Estratégia offline

O dispositivo administrativo autorizado é a autoridade operacional
durante uma interrupção de internet.

-   O organizador pode continuar registrando ações offline no
    dispositivo autorizado.
-   Armazene os eventos localmente, em ordem, com IDs únicos e estado de
    sincronização.
-   Mostre claramente que a mesa está offline e quantos eventos aguardam
    sincronização.
-   Não prometa que os celulares dos jogadores continuarão sincronizados
    sem internet.
-   Não permita que vários dispositivos independentes assumam autoridade
    offline simultaneamente.
-   Ao voltar a conexão, sincronize de forma idempotente, valide a
    sequência e compare com o estado remoto.
-   Em caso de conflito, bloqueie a sincronização automática destrutiva
    e apresente um procedimento seguro de recuperação.
-   Documente o que funciona offline e o que exige conexão.

O protocolo detalhado (pulsação, limiares, fila e recuperação de
conflitos) está aprovado na seção 5.8.

### Modelo de dados (implementado em `supabase/migrations`)

-   Clientes (`authenticated`) têm **somente SELECT**, filtrado por RLS;
    `anon` não tem acesso. Nenhuma tabela aceita escrita direta do
    navegador.
-   Toda escrita passa por Edge Function → motor (`applyAction`) →
    `public.commit_tournament_action` (ou `create_tournament`), funções
    executáveis **apenas pelo `service_role`**. Elas aceitam estado já
    calculado; nunca conceda `EXECUTE` a `anon`/`authenticated`.
-   `tournaments.state` é o snapshot oficial; `players` e `hands` são
    projeções gravadas na mesma transação.
-   `tournament_actions`, `tournament_events` e `admin_adjustments` são
    append-only (gatilhos bloqueiam UPDATE/DELETE/TRUNCATE para todos os
    papéis). Por isso torneios com histórico não podem ser apagados.
-   Jogadores leem eventos da mão atual e gerais durante o torneio, e
    todo o histórico e os ajustes após o encerramento.
-   Funções auxiliares de RLS ficam no schema `private` (fora da API).
-   O `service_role` **não** recebe privilégios automáticos em tabelas
    novas neste projeto (`BYPASSRLS` não substitui `GRANT`). Toda tabela
    nova precisa de `GRANT` explícito e mínimo ao `service_role` em
    migration; o stub de testes modela esse pior caso.
-   Objetos futuros nascem sem acesso: os privilégios padrão de `anon`,
    `authenticated` e `PUBLIC` (EXECUTE de funções, de forma global)
    foram revogados. Toda tabela/função nova precisa de `GRANT`
    explícito.
-   Conservação de fichas também é garantida no banco: o gatilho
    `tournaments_chip_conservation` rejeita qualquer snapshot em que
    stacks + contribuições da mão em andamento ≠ stack inicial × nº de
    jogadores, ou com valores não inteiros/negativos.
-   Limite de fichas: stack inicial e blinds até 10¹² (`MAX_CHIP_AMOUNT`
    no motor e `CHECK` no banco), para o total caber em inteiro seguro.

### Edge Functions (implementadas em `supabase/functions`)

**Por que Edge Function + função SQL (e não só RPC):** o motor de poker é
TypeScript e precisa rodar idêntico no servidor e no dispositivo
administrativo offline (5.8). Reescrevê-lo em PL/pgSQL duplicaria a regra
mais crítica do produto. Por isso: a Edge Function `apply-action` valida a
entrada, deriva a autoria da sessão e roda o motor; a função SQL
`commit_tournament_action` (somente `service_role`) garante a
atomicidade — trava do torneio (`FOR UPDATE`), idempotência pelo UUID da
ação, versão esperada, sequência, eventos, snapshot e projeções numa única
transação. Checagens na Edge Function (versão, idempotência) são só atalhos;
a decisão final em corrida é sempre do SQL.

-   `create-tournament`, `join-tournament` e `apply-action`. A lógica de
    cada uma fica em `_shared/*.ts` (sem APIs Deno, testada no Vitest
    contra PGlite por meio da interface `Backend`); `index.ts` e
    `*.deno.ts` são apenas a casca Deno com o cliente `service_role`.
-   O motor de poker é importado de `src/features/poker-engine` pelas
    funções. Por isso os imports internos do motor usam extensão `.ts`
    (exigência do Deno); mantenha essa convenção.
-   A sessão é validada no código (`auth.getUser`), com
    `verify_jwt = false` em `supabase/config.jsonc`.
-   O cliente nunca envia `by`: a autoria é derivada da sessão
    (organizador dono ou participante vinculado).
-   Autorização vem antes de qualquer outra consulta (inclusive a de
    idempotência), para quem não participa não obter dados do torneio.
-   Ajustes auditados precisam descrever a ação: `blind_level_change`
    só com `SET_BLIND_LEVEL`; `offline_recovery` só com
    `origin: offline_sync`; os demais tipos ainda não são aceitos.

### Dispositivo administrativo (implementado)

-   Edge Function `admin-device` (`register`, `heartbeat`, `transfer`),
    só para o organizador dono. Funções SQL `register_admin_device`,
    `admin_heartbeat` e `transfer_admin_device` (somente
    `service_role`).
-   O banco guarda só o **SHA-256** do ID do dispositivo
    (`admin_devices.device_id_hash`): o organizador lê essa tabela de
    qualquer aparelho, e o ID em texto puro permitiria a um aparelho
    somente leitura se passar pelo autorizado.
-   `apply-action`: ação de organizador exige `deviceId` do dispositivo
    autorizado (`READ_ONLY_DEVICE` / `ADMIN_DEVICE_NOT_REGISTERED`);
    ação de jogador é rejeitada (`TABLE_OFFLINE`) se não houver
    dispositivo registrado ou se a última pulsação tiver mais de 10 s.
-   Transferência exige `confirm: true` e motivo; revoga o anterior e
    grava ajuste `admin_device_transfer`.
-   Cliente: `src/features/admin-device` (`getOrCreateDeviceId`,
    `AdminDeviceSession`, `createAdminDeviceTransport`). A sessão pulsa
    a cada 5 s e só entra em `offline-authority` após 15 s sem pulsação
    aceita **e** com registro confirmado pelo servidor.

## 9. Direção visual e UX

Crie uma identidade visual própria para o Poker Manager. A interface
deve parecer um produto real, consistente e bem acabado --- não um
dashboard genérico.

### Direção estética

-   Tema escuro como padrão.
-   Fundo grafite/preto profundo.
-   Verde inspirado nas mesas de poker como cor principal de ação.
-   Dourado apenas como detalhe de destaque, sem exagero.
-   Tipografia moderna, legível e com hierarquia clara.
-   Cards e painéis organizados, bordas discretas e espaçamento
    consistente.
-   Animações sutis, rápidas e funcionais.
-   Ícones coerentes e acessíveis.

Evite excesso de gradientes, sombras, efeitos decorativos, textos
pequenos e informação concorrendo pela atenção.

### Princípios de UX

-   Priorize leitura rápida durante uma partida.
-   Destaque o stack, a aposta atual, o valor para Call e o jogador da
    vez.
-   Use botões grandes para ações do jogador.
-   Diferencie claramente estados ativo, aguardando, concluído,
    eliminado, offline e erro.
-   Forneça feedback imediato, mas nunca mostre uma ação como confirmada
    antes da confirmação do servidor.
-   Confirme ações administrativas irreversíveis ou de alto impacto.
-   Projete estados vazios, carregamento, erro, ausência de conexão e
    reconexão.
-   Considere acessibilidade: contraste, foco por teclado, rótulos,
    áreas de toque e mensagens compreensíveis.

### Gestão de entrada (implementado)

-   Edge Function `manage-entry` (organizador, **dispositivo autorizado**,
    `confirm: true`): `release_player` ("trocar dispositivo", com motivo;
    ajuste `player_device_release` com `playerId`, sem o id do usuário
    anônimo) e `rotate_join_token` (novo QR; o antigo deixa de valer;
    quem já entrou continua vinculado).
-   O token do QR nunca é guardado em texto puro no servidor. Reexibir o QR
    usa a cópia local no dispositivo do organizador
    (`src/features/entry/join-token-cache.ts`); sem ela, gera-se um novo.
-   Link de entrada: `/entrar/<torneio>#<token>` — o token vai no
    **fragmento**, que o navegador não envia ao servidor (fora de logs e
    do `Referer`). Use `buildJoinUrl`/`parseJoinUrl`.
-   Checagem de dispositivo autorizado centralizada em
    `supabase/functions/_shared/authorization.ts`; use-a em toda operação
    nova do organizador.

### Frontend (implementado)

-   Rotas: `/login`, `/organizador`, `/organizador/novo`,
    `/organizador/torneios/:id` (painel), `/entrar/:id#token` (QR) e
    `/mesa/:id` (jogador). Telas carregadas sob demanda (`lazy`).
-   Telas não calculam regras: a visão da mesa vem de
    `src/features/table/view-model.ts` e as ações legais de
    `getLegalActions` do motor. Validações de formulário de fichas usam o
    próprio motor (`createTournament`), não um schema duplicado.
-   Estado do torneio = sempre o snapshot do banco. O Realtime só avisa
    que mudou (refetch); sem Realtime, consulta a cada 2 s. Ações levam UUID
    novo e a versão exibida; o resultado só aparece após o servidor.
-   Componentes base em `src/components/ui` (Button, Card, Field, Notice,
    ConfirmDialog com `<dialog>` nativo). Operações de alto impacto usam
    ConfirmDialog (com motivo quando auditadas).

### Testes e2e (implementado)

-   `npm run e2e` sobe um **Supabase falso** (`tests/e2e/fake-supabase`):
    PGlite com as migrations reais, REST executado sob RLS com o `sub` da
    sessão e os núcleos reais das Edge Functions. Nunca usa o projeto real
    (`.env.e2e`, build `--mode e2e`).
-   Ao adicionar consultas REST no app, inclua tabela/colunas/filtros no
    servidor falso; ao criar Edge Functions, registre o handler nele.

### Cores e acessibilidade (implementado)

-   Use os tokens semânticos de `src/styles/index.css` nas telas:
    `action`/`action-hover` com `on-action` para botões de ação,
    `muted` para texto secundário, `focus-ring` para foco. Não use as
    cores cruas (`felt-500`, `text-white`…) em botões.
-   O contraste WCAG AA de cada par é testado em
    `tests/unit/theme-contrast.test.ts`: ao criar um par novo, inclua-o.
-   Hover escurece o fundo do botão, nunca clareia.
-   Texto visível com no mínimo 14px (verificado no e2e).
-   Toda página usa `PageShell` com `title` (título da aba) e recebe o
    foco nas navegações internas, para leitores de tela anunciarem a
    troca de página.

### Responsividade

Projete primeiro para celular, sem prejudicar tablets e desktop.

-   Jogador: interface enxuta, fácil de operar com uma mão.
-   Organizador: painel com visão geral da mesa e controles acessíveis;
    em telas grandes, aproveite o espaço sem espalhar informações.
-   Não dependa de larguras fixas.
-   Teste pelo menos larguras mobile, tablet e desktop.
-   Evite rolagem horizontal desnecessária.

## 10. Integração com Figma via MCP

O Figma será utilizado como ferramenta de design do frontend. Quando
houver um servidor MCP do Figma configurado no ambiente do Claude Code,
use-o como fonte de referência para inspecionar os designs e implementar
as telas.

### Procedimento obrigatório ao trabalhar com designs do Figma

1.  Verifique quais ferramentas MCP estão realmente disponíveis e quais
    operações elas suportam.
2.  Se o usuário fornecer um link de arquivo, página, frame ou
    componente do Figma, use a integração disponível para localizar o
    design correspondente.
3.  Inspecione frames, páginas, componentes, variantes, estilos,
    variáveis/tokens, tipografia, cores, espaçamentos, assets e
    comportamento responsivo quando essas informações estiverem
    disponíveis.
4.  Identifique quais elementos são componentes compartilhados e quais
    são específicos da tela.
5.  Antes de implementar, resuma o que encontrou e aponte ambiguidades
    relevantes.
6.  Implemente o design no React usando componentes reutilizáveis e os
    padrões do projeto.
7.  Reutilize assets exportados do Figma quando permitido e disponíveis.
    Não substitua logos ou imagens por aproximações sem necessidade.
8.  Compare a implementação com o design de referência usando
    screenshots e Playwright, quando essas ferramentas estiverem
    disponíveis.
9.  Corrija diferenças importantes de layout, tipografia, cor,
    espaçamento, dimensões e responsividade.
10. Preserve a lógica de negócio e a acessibilidade ao reproduzir o
    design.

### Regras para a integração

-   Não presuma nomes de ferramentas, comandos, servidores ou recursos
    MCP. Descubra a configuração real disponível no ambiente.
-   Não afirme que acessou o Figma se a conexão ou a ferramenta não
    estiver disponível.
-   Se o MCP não estiver configurado, explique o que falta e peça o link
    do Figma ou a configuração necessária. Continue apenas com tarefas
    que não dependam desse acesso.
-   Não invente conteúdo de frames que não conseguiu inspecionar.
-   Não altere o arquivo de design do Figma sem pedido explícito.
-   Trate o Figma como referência visual; regras de negócio e
    comportamento precisam continuar coerentes com este documento.
-   Quando o design divergir de requisitos funcionais ou de
    acessibilidade, sinalize o conflito antes de decidir.
-   Não copie cegamente medidas fixas se o layout exigir adaptação
    responsiva.

### Objetivo da integração

O fluxo esperado é:

**Figma → inspeção via MCP → entendimento do design → implementação
React → validação visual no navegador → ajustes.**

O Claude Code deve atuar como ponte entre design e implementação,
mantendo fidelidade visual sem sacrificar qualidade técnica.

## 11. Validação visual e ferramentas de navegador

Sempre que possível, use Playwright ou integração de navegador
disponível para abrir a aplicação e verificar o resultado real.

-   Teste fluxos completos, não apenas a renderização inicial.
-   Capture screenshots em resoluções mobile, tablet e desktop.
-   Verifique alinhamento, hierarquia, espaçamento, overflow, contraste
    e legibilidade.
-   Teste botões, formulários, modais, estados de erro e navegação.
-   Compare com o Figma quando houver design de referência acessível.
-   Não declare uma tela visualmente validada apenas porque o código
    compila.
-   Se não houver navegador ou Playwright configurado, informe a
    limitação e prepare testes executáveis; não simule uma validação que
    não aconteceu.

## 12. Testes obrigatórios

Crie testes para regras críticas do domínio e para os principais fluxos
da aplicação.

Casos importantes incluem:

-   Ação fora da vez.
-   Ação duplicada ou reenvio de requisição.
-   Call com valor correto.
-   Raise mínimo e raise inválido.
-   Aposta maior que o stack.
-   All-in.
-   Jogador que já contribuiu parcialmente.
-   Side pots com diferentes stacks.
-   Raise incompleto (all-in curto) e reabertura por all-ins somados.
-   Aposta não paga devolvida ao apostador.
-   Split pot e distribuição de fichas ímpares.
-   Rotação do botão e blinds, incluindo eliminações e transição para
    heads-up.
-   Mudança de nível de blinds apenas na mão seguinte.
-   Jogador ausente (blinds postados e fold automático).
-   Anular mão e desfazer última ação.
-   Fold e elegibilidade aos potes.
-   Eliminação.
-   Distribuição de fichas.
-   Concorrência entre ações.
-   Reconexão e atualização de estado.
-   Evento offline pendente e sincronização.
-   Permissões de organizador e jogador.
-   Responsividade e fluxo de entrada por QR Code.

Execute lint, testes e build após mudanças relevantes. Corrija falhas
introduzidas antes de encerrar a tarefa.

## 13. Documentação e memória do projeto

Mantenha estes arquivos atualizados:

-   `CLAUDE.md`: contexto, decisões e regras permanentes do projeto.
-   `PROJECT_STATUS.md`: etapa atual, entregas concluídas, pendências,
    riscos e próximos passos.
-   `README.md`: instalação, execução local, configuração, testes e
    publicação.
-   Documentação técnica adicional quando a complexidade justificar.

Ao concluir uma etapa, atualize `PROJECT_STATUS.md` com: - O que foi
implementado. - Arquivos relevantes alterados. - Testes executados e
resultados. - Decisões tomadas. - Limitações e problemas conhecidos. -
Próxima etapa sugerida.

Não registre como concluído algo que não foi testado.

## 14. Forma de trabalhar

Para cada tarefa:

1.  Leia este arquivo e examine o estado atual do repositório.
2.  Entenda o pedido e identifique dependências.
3.  Apresente um plano curto quando a tarefa for ampla ou arriscada.
4.  Implemente em mudanças pequenas e coerentes.
5.  Não sobrescreva trabalho existente sem necessidade.
6.  Execute testes, lint e build pertinentes.
7.  Revise segurança, acessibilidade e responsividade quando aplicável.
8.  Atualize a documentação.
9.  Informe o que foi feito, o que foi testado e o que ficou pendente.

Não pare para pedir autorização a cada pequeno detalhe de implementação.
Tome decisões técnicas razoáveis dentro do escopo aprovado. Pergunte
quando houver ambiguidade de produto, risco de perda de dados, mudança
de regra ou decisão difícil de reverter.

Não faça uma implementação fictícia para aparentar progresso. Se uma
integração depender de credenciais, configuração externa ou acesso que
não existe, informe isso claramente.

## 15. Fora do escopo, salvo aprovação explícita

Não implemente por conta própria:

-   Dinheiro real, depósitos, saques ou pagamentos.
-   Rebuy ou add-on.
-   Múltiplas mesas por torneio.
-   Qualquer modalidade além de No-Limit Texas Hold'em (Omaha, Limit,
    Pot-Limit, Stud, Draw, cash game etc.).
-   Antes, intervalos (breaks) e troca de fichas (color-up).
-   Aplicativos nativos separados.
-   Avaliação automática de mãos/cartas.
-   Funcionalidades comerciais, assinaturas ou marketplace.
-   Integrações externas não aprovadas.

## 16. Critério de sucesso

O Poker Manager será considerado bem encaminhado quando:

-   Organizador consegue criar e administrar um torneio de mesa única.
-   Jogadores entram por QR Code/link e veem sua própria situação.
-   Ações válidas são registradas e validadas pelo servidor.
-   Stacks e apostas são atualizados de forma consistente.
-   Todos os dispositivos conectados recebem atualizações confiáveis.
-   O histórico permite auditar as movimentações.
-   O dispositivo administrativo consegue operar offline dentro dos
    limites documentados e sincronizar com segurança.
-   A aplicação é responsiva e utilizável em iPhone, Android, tablet e
    computador.
-   O design implementado acompanha os arquivos do Figma quando a
    integração estiver disponível.
-   Testes automatizados cobrem as regras críticas.

**Prioridade máxima: integridade das fichas, segurança, confiabilidade
das regras e clareza durante uma partida real. O design deve ser
excelente, mas nunca pode comprometer esses fundamentos.**
