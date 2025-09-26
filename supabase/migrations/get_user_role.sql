create or replace function get_user_role()
returns text
language plpgsql
security definer set search_path = public
as $$
begin
  return (
    select raw_app_meta_data->>'role'
    from auth.users
    where id = auth.uid()
  );
end;
$$;
