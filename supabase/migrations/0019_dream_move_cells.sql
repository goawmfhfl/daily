-- dream_move_cells: 실천 칸을 다른 카테고리(같은 판)의 자리로 옮기거나, 다른 카테고리의 칸과 맞바꾼다.
-- dream_move 와 같은 방식: 옮길 행을 100+자리로 비켜 두고 카테고리를 바꾼 뒤 내린다 (자리 유니크 인덱스 때문).
-- 같은 판인지·살아 있는 카테고리인지는 API 가 먼저 확인한다. security invoker 라 RLS 가 그대로 걸린다.
create or replace function public.dream_move_cells(p_ids uuid[], p_categories uuid[], p_positions smallint[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if cardinality(p_ids) <> cardinality(p_positions) or cardinality(p_ids) <> cardinality(p_categories) then
    raise exception 'ids, categories and positions differ in length';
  end if;
  update public.dream_cells c set category_id = p.cat, position = 100 + p.pos
    from unnest(p_ids, p_categories, p_positions) as p(id, cat, pos)
    where c.id = p.id and c.archived_at is null;
  update public.dream_cells set position = position - 100
    where id = any(p_ids) and position >= 100;
end;
$$;
revoke execute on function public.dream_move_cells(uuid[], uuid[], smallint[]) from public, anon;
grant execute on function public.dream_move_cells(uuid[], uuid[], smallint[]) to authenticated;
