-- =============================================================================
-- Endurecimento de integridade e privilégios (revisão de 2026-12-13)
--
-- 1. Conservação de fichas verificada no banco: todo snapshot gravado em
--    tournaments.state precisa somar exatamente stack inicial × jogadores
--    (stacks + contribuições da mão em andamento). Defesa em profundidade
--    contra bugs no motor ou nas Edge Functions.
-- 2. Limite de 10^12 para stack inicial e blinds (o total da mesa continua
--    inteiro seguro no JavaScript). Mesmo limite do motor (MAX_CHIP_AMOUNT).
-- 3. Objetos futuros no schema public nascem sem acesso para anon,
--    authenticated e PUBLIC: cada tabela/função nova exige GRANT explícito.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Conservação de fichas
-- -----------------------------------------------------------------------------

create function private.assert_chip_conservation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_state      jsonb := new.state;
  v_players    jsonb := v_state -> 'players';
  v_hand       jsonb := v_state -> 'hand';
  v_stack_sum  numeric := 0;
  v_pot_sum    numeric := 0;
  v_expected   numeric;
  v_value      jsonb;
begin
  if jsonb_typeof(v_players) is distinct from 'array' then
    raise exception 'Snapshot sem lista de jogadores.' using errcode = 'P0001';
  end if;

  if (v_state -> 'config' ->> 'startingStack')::bigint is distinct from new.starting_stack
     or (v_state -> 'config' ->> 'chipUnit')::bigint is distinct from new.chip_unit then
    raise exception 'Configuração do snapshot diverge do torneio.' using errcode = 'P0001';
  end if;

  for v_value in select value -> 'stack' from jsonb_array_elements(v_players) loop
    if jsonb_typeof(v_value) is distinct from 'number'
       or (v_value #>> '{}')::numeric <> trunc((v_value #>> '{}')::numeric)
       or (v_value #>> '{}')::numeric < 0 then
      raise exception 'Stack inválido no snapshot: deve ser inteiro não negativo.'
        using errcode = 'P0001';
    end if;
    v_stack_sum := v_stack_sum + (v_value #>> '{}')::numeric;
  end loop;

  if jsonb_typeof(v_hand) = 'object' and v_hand ->> 'phase' <> 'complete' then
    for v_value in select value -> 'committedThisHand' from jsonb_array_elements(v_hand -> 'seats') loop
      if jsonb_typeof(v_value) is distinct from 'number'
         or (v_value #>> '{}')::numeric <> trunc((v_value #>> '{}')::numeric)
         or (v_value #>> '{}')::numeric < 0 then
        raise exception 'Contribuição inválida no snapshot: deve ser inteiro não negativo.'
          using errcode = 'P0001';
      end if;
      v_pot_sum := v_pot_sum + (v_value #>> '{}')::numeric;
    end loop;
  end if;

  v_expected := new.starting_stack::numeric * jsonb_array_length(v_players);
  if v_stack_sum + v_pot_sum <> v_expected then
    raise exception 'Conservação de fichas violada: esperado %, encontrado % (stacks %, mão %).',
      v_expected, v_stack_sum + v_pot_sum, v_stack_sum, v_pot_sum
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger tournaments_chip_conservation
  before insert or update of state, starting_stack, chip_unit on public.tournaments
  for each row execute function private.assert_chip_conservation();

-- -----------------------------------------------------------------------------
-- 2. Limites de valores
-- -----------------------------------------------------------------------------

alter table public.tournaments
  add constraint tournaments_chip_amount_limit
  check (starting_stack <= 1000000000000 and chip_unit <= 1000000000000);

alter table public.blind_levels
  add constraint blind_levels_chip_amount_limit
  check (big_blind <= 1000000000000);

-- -----------------------------------------------------------------------------
-- 3. Privilégios padrão de objetos futuros (criados pelo papel das migrations)
-- -----------------------------------------------------------------------------

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- O EXECUTE para PUBLIC é um padrão GLOBAL do PostgreSQL: só sai na forma sem
-- "in schema". Vale para funções futuras criadas por este papel em qualquer
-- schema; funções que precisam de acesso recebem GRANT explícito.
alter default privileges revoke execute on functions from public;
