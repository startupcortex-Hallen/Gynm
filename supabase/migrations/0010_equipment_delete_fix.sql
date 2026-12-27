-- 0010: corrige exclusão definitiva de aparelhos
-- O trigger de histórico (AFTER DELETE) inseria uma linha em equipment_history com o id do aparelho
-- já removido, violando a FK equipment_history_equipment_id_fkey e bloqueando qualquer exclusão.
-- A partir desta migration o histórico acompanha o aparelho (ON DELETE CASCADE) e o trigger não
-- insere nova linha no DELETE; o snapshot da exclusão permanece em audit_log.

create or replace function private.log_equipment_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    return old;
  end if;
  insert into public.equipment_history(equipment_id, changed_by, action, snapshot)
  values (new.id, auth.uid(), lower(tg_op), to_jsonb(new));
  return new;
end $$;

alter table public.equipment_history drop constraint if exists equipment_history_equipment_id_fkey;
alter table public.equipment_history
  add constraint equipment_history_equipment_id_fkey
  foreign key (equipment_id) references public.equipment(id) on delete cascade;
