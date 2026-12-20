-- Private native AiAutoCad documents, separate from local history and billing archives.
-- Verified JWT claims supply authority. Expected owner/session are extra refusal checks.
begin;
do $install$
declare
  prefix text;
  ns text;
begin
  foreach prefix in array array['adigunaiautocad','adigunaiautocad_preview'] loop
    ns := prefix || '_private';
    if to_regprocedure(format('%I.has_verified_session()',ns)) is null then
      raise exception 'Missing AiAutoCad session helper in %', ns;
    end if;
    execute format($tables$
      create table %1$I.workspace_projects (
        owner_id uuid not null references %1$I.product_accounts(user_id) on delete cascade,
        id text not null check (length(id) between 1 and 200),
        document jsonb not null check (octet_length(document::text) <= 5242880),
        revision bigint not null,
        updated_at timestamptz not null,
        primary key (owner_id,id)
      );
      create table %1$I.workspace_profiles (
        owner_id uuid primary key references %1$I.product_accounts(user_id) on delete cascade,
        display_name text not null check (length(display_name) between 1 and 100),
        avatar text check (octet_length(avatar) <= 350000),
        revision bigint not null,
        updated_at timestamptz not null
      );
      alter table %1$I.workspace_projects enable row level security;
      alter table %1$I.workspace_profiles enable row level security;
      revoke all on %1$I.workspace_projects, %1$I.workspace_profiles from public, anon, authenticated;
    $tables$,ns);
    execute format($function$
      create function %1$I.workspace(operation text, expected_owner uuid, expected_session uuid, payload jsonb)
      returns jsonb language plpgsql volatile security definer set search_path = ''
      as $body$
      declare
        actor uuid := auth.uid();
        doc jsonb := payload->'document';
        item_id text := payload->>'id';
        label text := btrim(payload->>'displayName');
        photo text := payload->>'avatar';
        image_bytes bytea;
        previous bigint;
        rev bigint;
        stamp timestamptz;
        result jsonb;
        invalid constant jsonb := '{"ok":false,"error":"invalid"}';
        denied constant jsonb := '{"ok":false,"error":"unauthorized"}';
        conflict_result constant jsonb := '{"ok":false,"error":"conflict"}';
        missing constant jsonb := '{"ok":false,"error":"not-found"}';
      begin
        if actor is null or expected_owner is distinct from actor
           or expected_session is null or expected_session::text is distinct from (auth.jwt()->>'session_id')
           or %1$I.has_verified_session() is not true then return denied; end if;
        if jsonb_typeof(payload) is distinct from 'object' or operation is null then return invalid; end if;
        if operation='project-list' then
          select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',document->>'project',
            'revision',revision,'updatedAt',updated_at) order by updated_at desc,id),'[]') into result
          from %1$I.workspace_projects where owner_id=actor;
          return jsonb_build_object('ok',true,'projects',result);
        end if;
        if operation in ('project-read','project-save','project-delete') and
          (jsonb_typeof(payload->'id') is distinct from 'string' or length(btrim(item_id))=0
           or length(item_id)>200 or item_id ~ '[[:cntrl:]]') then return invalid; end if;
        if operation='project-read' then
          select jsonb_build_object('id',id,'name',document->>'project','document',document,
            'revision',revision,'updatedAt',updated_at) into result
          from %1$I.workspace_projects where owner_id=actor and id=item_id;
          if not found then return missing; end if;
          return jsonb_build_object('ok',true,'project',result);
        elsif operation='profile-read' then
          select jsonb_build_object('displayName',display_name,'avatar',avatar,
            'revision',revision,'updatedAt',updated_at) into result
          from %1$I.workspace_profiles where owner_id=actor;
          return jsonb_build_object('ok',true,'profile',result);
        end if;
        if operation not in ('project-save','project-delete','profile-save','profile-delete')
          or not (payload ? 'expectedRevision') then return invalid; end if;
        if payload->'expectedRevision' <> 'null'::jsonb then
          if jsonb_typeof(payload->'expectedRevision') <> 'number'
             or payload->>'expectedRevision' !~ '^[1-9][0-9]{0,15}$' then return invalid; end if;
          previous := (payload->>'expectedRevision')::bigint;
        end if;
        if operation in ('project-delete','profile-delete') and previous is null then return invalid; end if;
        -- Serialize quota checks per owner. The provider session must still exist after the wait.
        perform 1 from %1$I.product_accounts where user_id=actor for update;
        if not found then return denied; end if;
        perform 1 from %1$I.verified_sessions
          where user_id=actor and session_id=expected_session and expires_at>clock_timestamp() for share;
        if not found or %1$I.has_verified_session() is not true then return denied; end if;
        stamp := clock_timestamp();
        rev := greatest(floor(extract(epoch from stamp)*1000000)::bigint,previous+1);
        if operation='project-delete' then
          delete from %1$I.workspace_projects where owner_id=actor and id=item_id and revision=previous;
        elsif operation='profile-delete' then
          delete from %1$I.workspace_profiles where owner_id=actor and revision=previous;
        elsif operation='project-save' then
          -- Native import validation still runs at the product boundary before use.
          if jsonb_typeof(doc) is distinct from 'object' or octet_length(doc::text)>5242880
             or doc->>'format' is distinct from 'adigun-ai-autocad-workspace'
             or jsonb_typeof(doc->'version') is distinct from 'number' or doc->'version' not in ('1'::jsonb,'2'::jsonb)
             or doc->'projectModel'->'id' is distinct from payload->'id'
             or jsonb_typeof(doc->'project') is distinct from 'string' or length(btrim(doc->>'project'))=0
             or length(doc->>'project')>80 or doc->>'project' ~ '[[:cntrl:]]'
             or jsonb_typeof(doc->'projectModel'->'sections') is distinct from 'array'
             or jsonb_typeof(doc->'projectModel'->'sheets') is distinct from 'array'
             or jsonb_typeof(doc->'objects') is distinct from 'array'
             or jsonb_typeof(doc->'sheets') is distinct from 'array' then return invalid; end if;
          if previous is null then
            if (select count(*) from %1$I.workspace_projects where owner_id=actor)>=25 then
              return '{"ok":false,"error":"limit"}'; end if;
            insert into %1$I.workspace_projects values(actor,item_id,doc,rev,stamp) on conflict do nothing;
          else
            update %1$I.workspace_projects set document=doc,revision=rev,updated_at=stamp
              where owner_id=actor and id=item_id and revision=previous;
          end if;
          if not found then return conflict_result; end if;
          return jsonb_build_object('ok',true,'project',jsonb_build_object('id',item_id,
            'name',doc->>'project','document',doc,'revision',rev,'updatedAt',stamp));
        else
          if jsonb_typeof(payload->'displayName') is distinct from 'string' or length(label) not between 1 and 100
             or label ~ '[[:cntrl:]]' or not (payload ? 'avatar') then return invalid; end if;
          if photo is not null then
            if octet_length(photo)>350000 or photo !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'
              then return invalid; end if;
            begin
              image_bytes := decode(split_part(photo,',',2),'base64');
            exception when data_exception then return invalid;
            end;
            if not ((photo like 'data:image/png;%%' and substring(image_bytes from 1 for 8)=decode('89504e470d0a1a0a','hex'))
              or (photo like 'data:image/jpeg;%%' and substring(image_bytes from 1 for 3)=decode('ffd8ff','hex'))
              or (photo like 'data:image/webp;%%' and substring(image_bytes from 1 for 4)=decode('52494646','hex')
                and substring(image_bytes from 9 for 4)=decode('57454250','hex'))) then return invalid; end if;
          end if;
          if previous is null then
            insert into %1$I.workspace_profiles values(actor,label,photo,rev,stamp) on conflict do nothing;
          else
            update %1$I.workspace_profiles set display_name=label,avatar=photo,revision=rev,updated_at=stamp
              where owner_id=actor and revision=previous;
          end if;
          if not found then return conflict_result; end if;
          return jsonb_build_object('ok',true,'profile',jsonb_build_object('displayName',label,
            'avatar',photo,'revision',rev,'updatedAt',stamp));
        end if;
        if not found then return conflict_result; end if;
        return '{"ok":true}';
      end;
      $body$;
      create function public.%2$I(operation text,expected_owner uuid,expected_session uuid,payload jsonb)
      returns jsonb language sql volatile security invoker set search_path = ''
      as $wrap$ select %1$I.workspace(operation,expected_owner,expected_session,payload) $wrap$;
      revoke all on function %1$I.workspace(text,uuid,uuid,jsonb),public.%2$I(text,uuid,uuid,jsonb)
        from public,anon,authenticated;
      grant execute on function %1$I.workspace(text,uuid,uuid,jsonb),public.%2$I(text,uuid,uuid,jsonb)
        to authenticated;
    $function$,ns,prefix||'_workspace');
  end loop;
end
$install$;
commit;
