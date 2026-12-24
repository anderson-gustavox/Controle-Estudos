-- Zera Edital: banco na nuvem (Supabase).
-- Cole tudo no SQL Editor do projeto e clique em Run. Pode rodar de novo sem perder dados.

-- Cada pessoa tem UMA linha, com todos os dados dela em JSON (mesmo formato do backup do app).
-- "versao" impede que um aparelho grave por cima do que outro acabou de gravar.
create table if not exists public.dados_usuario (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  dados         jsonb not null,
  versao        bigint not null default 1,
  gravacao      uuid,
  atualizado_em timestamptz not null default now(),
  constraint dados_tamanho_maximo check (octet_length(dados::text) < 5000000)
);

-- Cópia de segurança: guarda como os dados estavam antes da 1ª alteração de cada dia (últimos 14 dias com uso).
-- O app não lê esta tabela; ela serve para recuperar dados pelo painel.
create table if not exists public.dados_historico (
  user_id uuid not null references auth.users (id) on delete cascade,
  dia     date not null default current_date,
  dados   jsonb not null,
  primary key (user_id, dia)
);

-- Segurança (RLS): cada pessoa só enxerga e altera a própria linha.
alter table public.dados_usuario enable row level security;
alter table public.dados_historico enable row level security; -- sem políticas: ninguém acessa pelo app

revoke all on public.dados_usuario, public.dados_historico from anon, authenticated;
grant select, insert, update on public.dados_usuario to authenticated;

drop policy if exists "ler os proprios dados" on public.dados_usuario;
create policy "ler os proprios dados" on public.dados_usuario
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "criar os proprios dados" on public.dados_usuario;
create policy "criar os proprios dados" on public.dados_usuario
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "alterar os proprios dados" on public.dados_usuario;
create policy "alterar os proprios dados" on public.dados_usuario
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.ao_alterar_dados()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  insert into public.dados_historico (user_id, dados)
    values (old.user_id, old.dados)
    on conflict (user_id, dia) do nothing;
  delete from public.dados_historico h
    where h.user_id = old.user_id
      and h.dia not in (
        select x.dia from public.dados_historico x
        where x.user_id = old.user_id order by x.dia desc limit 14
      );
  return new;
end;
$$;

revoke execute on function public.ao_alterar_dados() from public, anon, authenticated;

drop trigger if exists ao_alterar_dados on public.dados_usuario;
create trigger ao_alterar_dados before update on public.dados_usuario
  for each row execute function public.ao_alterar_dados();
