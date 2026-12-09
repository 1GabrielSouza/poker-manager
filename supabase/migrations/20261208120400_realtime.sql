-- =============================================================================
-- Realtime: distribui mudanças aos dispositivos conectados.
-- O Realtime (postgres_changes) respeita a RLS de cada assinante; ele não é
-- mecanismo de autorização (seção 8). Tabelas sensíveis ficam de fora.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.tournaments,
      public.players,
      public.hands,
      public.tournament_events;
  end if;
end;
$$;
