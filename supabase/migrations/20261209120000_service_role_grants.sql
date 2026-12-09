-- =============================================================================
-- Privilégios explícitos do service_role (Edge Functions)
--
-- Em projetos Supabase recentes o service_role NÃO recebe privilégios
-- automáticos nas tabelas novas; BYPASSRLS ignora a RLS, mas não substitui
-- GRANT. Concede apenas o que as funções usam (menor privilégio):
-- * commit_tournament_action (SECURITY INVOKER): lê/atualiza torneio, sincroniza
--   jogadores e mãos, insere no histórico append-only.
-- * join-tournament: lê segredos e jogadores, cria vínculo de dispositivo.
-- * create_tournament é SECURITY DEFINER e não depende destes privilégios.
-- Histórico (actions/events/adjustments): somente SELECT e INSERT.
-- =============================================================================

grant select, update                 on public.tournaments        to service_role;
grant select                         on public.blind_levels       to service_role;
grant select, insert, update, delete on public.players            to service_role;
grant select, insert, delete         on public.player_devices     to service_role;
grant select                         on public.admin_devices      to service_role;
grant select                         on public.tournament_secrets to service_role;
grant select, insert, update         on public.hands              to service_role;
grant select, insert                 on public.tournament_actions to service_role;
grant select, insert                 on public.tournament_events  to service_role;
grant select, insert                 on public.admin_adjustments  to service_role;
