-- Additive lifecycle correction for existing product registries; ROOT reviews/applies.
-- No account/password recreation, provider setting, new customer data, or cross-product table.
begin;
do $migration$
declare prefix text;ns text;
begin
 foreach prefix in array array['adigunaiautocad','adigunaiautocad_preview'] loop
  ns:=prefix||'_private';
  if to_regclass(format('%I.verified_sessions',ns)) is null then raise exception 'Missing verified-session prerequisite: %',ns;end if;
  if to_regprocedure(format('public.%I()',prefix||'_revoke_product_session')) is not null then raise exception 'Revocation RPC already exists: inspect before migration';end if;
  execute format($definition$create or replace function %I.has_verified_session() returns boolean language sql stable security definer set search_path='' as $body$
   select (select auth.uid()) is not null and (select auth.jwt())->>'is_anonymous' is distinct from 'true'
    and case when jsonb_typeof((select auth.jwt())->'exp')='number' then ((select auth.jwt())->>'exp')::numeric>extract(epoch from statement_timestamp()) else false end
    and exists(select 1 from %I.verified_sessions verified
      join auth.sessions provider on provider.id=verified.session_id and provider.user_id=verified.user_id
      join auth.users person on person.id=verified.user_id
      where verified.user_id=(select auth.uid()) and verified.session_id::text=(select auth.jwt())->>'session_id'
      and verified.expires_at>statement_timestamp() and (provider.not_after is null or provider.not_after>statement_timestamp()) and person.email_confirmed_at is not null and person.is_anonymous is not true)
   $body$$definition$,ns,ns);
  execute format($definition$create function public.%I() returns boolean language plpgsql volatile security definer set search_path='' as $body$
   begin delete from %I.verified_sessions where user_id=(select auth.uid()) and session_id::text=(select auth.jwt())->>'session_id';return found;end
   $body$$definition$,prefix||'_revoke_product_session',ns);
  execute format('revoke execute on function public.%I() from public,anon,authenticated',prefix||'_revoke_product_session');
  execute format('grant execute on function public.%I() to authenticated',prefix||'_revoke_product_session');
 end loop;
end$migration$;
commit;
