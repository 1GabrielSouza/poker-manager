-- Stub mínimo do ambiente Supabase para testar as migrations no PGlite.
-- Reproduz apenas o necessário: papéis, privilégios padrão do schema public,
-- auth.users, auth.uid() e a publicação do Realtime. NÃO é usado em produção.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  is_anonymous boolean not null default false
);

-- No Supabase, auth.uid() lê o "sub" do JWT da requisição.
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth to anon, authenticated, service_role;

-- Privilégios padrão: o stub modela o PIOR caso em cada direção.
-- * anon/authenticated recebem tudo por padrão (projetos antigos): as
--   migrations precisam revogar explicitamente → testa vazamento.
-- * service_role NÃO recebe nada por padrão (projetos novos, confirmado no
--   projeto real em 2026-12-09): as migrations precisam conceder
--   explicitamente → testa que as Edge Functions funcionam.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant usage on types to anon, authenticated;

create publication supabase_realtime;
