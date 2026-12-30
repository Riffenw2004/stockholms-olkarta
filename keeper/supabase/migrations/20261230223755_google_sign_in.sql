-- Google sign-in.

-- Accounts made with a password are not checked by email yet, so anyone can
-- register someone else's address. Auth would normally join a Google sign-in to
-- the account with the same address, which would let that person read what the
-- real owner saves. One account therefore keeps the one way in it started with.
create function public.refuse_identity_linking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.identities i where i.user_id = new.user_id and i.id <> new.id) then
    raise exception 'This account already has another way to sign in';
  end if;
  return new;
end $$;
revoke execute on function public.refuse_identity_linking() from public, anon, authenticated;

create trigger refuse_identity_linking before insert on auth.identities
  for each row execute function public.refuse_identity_linking();

-- Google sends the name under other keys than KEEPER's own sign-up form.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, left(coalesce(
    new.raw_user_meta_data ->> 'display_name',
    split_part(new.raw_user_meta_data ->> 'full_name', ' ', 1),
    ''), 80));
  return new;
end $$;
