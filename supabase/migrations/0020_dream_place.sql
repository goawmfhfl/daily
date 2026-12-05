-- ───────── 꿈 만다라트: 자리 옮기기를 DB가 정한다 ─────────
-- 전에는 화면이 "그 자리에 누가 있는지" 보고 맞바꿀 짝을 정해 보냈다(dream_move / dream_move_cells).
-- 화면이 DB와 어긋나면(다른 탭·기기, 실패 뒤 되돌림, 늦게 온 응답) 짝 없이 이미 찬 자리로 옮기려다
-- dream_cells_slot 에 걸려 같은 자리로는 계속 옮겨지지 않았다.
-- 이제는 무엇을 어디로만 받고, 그 자리에 지금 누가 있는지는 DB가 판을 잠근 채 직접 찾아 맞바꾼다.
-- 같은 판의 옮기기는 판 행 잠금으로 한 줄로 서서 서로 엇갈리지 않는다.
-- 오류는 'dream:<이유>' 메시지로 올린다 (API가 사용자 문장으로 바꾼다).

-- 실천 칸 하나를 p_category 의 p_position 으로. p_category 가 없으면 지금 카테고리 안에서.
-- p_position 이 없으면 그 카테고리의 첫 빈 자리로. 자리에 칸이 있으면 옮기는 칸의 옛 자리로 맞바꾼다.
-- 바뀐 칸들(옮긴 칸, 맞바꾼 칸)을 돌려준다.
create or replace function public.dream_place_cell(p_cell uuid, p_category uuid default null, p_position smallint default null)
returns setof public.dream_cells
language plpgsql security invoker set search_path = public as $$
declare
  v_board uuid;
  v_cell public.dream_cells;
  v_to uuid;
  v_pos smallint := p_position;
  v_other uuid;
begin
  if v_pos is not null and (v_pos < 0 or v_pos > 7) then
    raise exception 'dream:bad_position';
  end if;

  select cat.board_id into v_board
    from public.dream_cells c join public.dream_categories cat on cat.id = c.category_id
    where c.id = p_cell and c.archived_at is null;
  if v_board is null then raise exception 'dream:cell_not_found'; end if;

  -- 판을 잠근다: 같은 판의 다른 옮기기는 이게 끝날 때까지 기다린다
  perform 1 from public.dream_boards where id = v_board and archived_at is null for no key update;
  if not found then raise exception 'dream:board_archived'; end if;

  -- 잠근 뒤 다시 읽는다 (기다리는 사이 바뀌었을 수 있다)
  select * into v_cell from public.dream_cells where id = p_cell and archived_at is null;
  if not found then raise exception 'dream:cell_not_found'; end if;
  v_to := coalesce(p_category, v_cell.category_id);
  if not exists (select 1 from public.dream_categories where id = v_cell.category_id and board_id = v_board and archived_at is null) then
    raise exception 'dream:cell_not_found';
  end if;
  if not exists (select 1 from public.dream_categories where id = v_to and board_id = v_board and archived_at is null) then
    raise exception 'dream:category_not_found';
  end if;

  if v_pos is null then
    if v_to = v_cell.category_id then
      return query select * from public.dream_cells where id = p_cell;
      return;
    end if;
    select min(s)::smallint into v_pos from generate_series(0, 7) s
      where not exists (select 1 from public.dream_cells where category_id = v_to and archived_at is null and position = s);
    if v_pos is null then raise exception 'dream:category_full'; end if;
  end if;

  if v_to = v_cell.category_id and v_pos = v_cell.position then
    return query select * from public.dream_cells where id = p_cell;
    return;
  end if;

  select id into v_other from public.dream_cells
    where category_id = v_to and position = v_pos and archived_at is null and id <> p_cell;

  -- 옮기는 칸을 잠깐 100번대로 비켜 두고 → 자리에 있던 칸을 옛 자리로 → 옮기는 칸을 제자리로
  update public.dream_cells set category_id = v_to, position = 100 + v_pos where id = p_cell;
  if v_other is not null then
    update public.dream_cells set category_id = v_cell.category_id, position = v_cell.position where id = v_other;
  end if;
  update public.dream_cells set position = v_pos where id = p_cell;

  return query select * from public.dream_cells where id = p_cell or id = v_other;
end;
$$;

-- 카테고리 하나를 판의 p_position 으로. 자리에 카테고리가 있으면 옛 자리로 맞바꾼다. 바뀐 카테고리들을 돌려준다.
create or replace function public.dream_place_category(p_category uuid, p_position smallint)
returns setof public.dream_categories
language plpgsql security invoker set search_path = public as $$
declare
  v_board uuid;
  v_cat public.dream_categories;
  v_other uuid;
begin
  if p_position is null or p_position < 0 or p_position > 7 then
    raise exception 'dream:bad_position';
  end if;

  select board_id into v_board from public.dream_categories where id = p_category and archived_at is null;
  if v_board is null then raise exception 'dream:category_not_found'; end if;

  perform 1 from public.dream_boards where id = v_board and archived_at is null for no key update;
  if not found then raise exception 'dream:board_archived'; end if;

  select * into v_cat from public.dream_categories where id = p_category and archived_at is null;
  if not found then raise exception 'dream:category_not_found'; end if;
  if v_cat.position = p_position then
    return query select * from public.dream_categories where id = p_category;
    return;
  end if;

  select id into v_other from public.dream_categories
    where board_id = v_board and position = p_position and archived_at is null and id <> p_category;

  update public.dream_categories set position = 100 + p_position where id = p_category;
  if v_other is not null then
    update public.dream_categories set position = v_cat.position where id = v_other;
  end if;
  update public.dream_categories set position = p_position where id = p_category;

  return query select * from public.dream_categories where id = p_category or id = v_other;
end;
$$;

revoke execute on function public.dream_place_cell(uuid, uuid, smallint) from public, anon;
grant execute on function public.dream_place_cell(uuid, uuid, smallint) to authenticated;
revoke execute on function public.dream_place_category(uuid, smallint) from public, anon;
grant execute on function public.dream_place_category(uuid, smallint) to authenticated;
