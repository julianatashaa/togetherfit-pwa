-- Denda follow-up for failed rounds: each partner marks their own denda as
-- done (round_partners.denda_done_at, created in 015). Allowed only on a
-- round that FAILED, only for the caller's own row. Can be undone (a
-- mis-tap), which clears the timestamp.
--
-- Deliberately not a blocker: the next round can be proposed while a denda
-- is still outstanding -- the app just keeps showing it until it's done.

create or replace function set_denda_done(p_round_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round rounds%rowtype;
begin
  v_round := lock_my_round(p_round_id);

  if v_round.status <> 'failed' then
    raise exception 'There is no denda to do for this round';
  end if;

  update round_partners
  set denda_done_at = case
    when p_done then coalesce(denda_done_at, now())
    else null
  end
  where round_id = p_round_id and user_id = auth.uid();
end;
$$;

revoke execute on function set_denda_done(uuid, boolean) from public, anon;
grant execute on function set_denda_done(uuid, boolean) to authenticated;
