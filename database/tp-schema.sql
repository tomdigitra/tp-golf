-- TP Course Guide only. Shared Supabase project remains available for other apps.
begin;
create schema if not exists tp_golf_private;
revoke all on schema tp_golf_private from public, anon, authenticated;
grant usage on schema tp_golf_private to authenticated;
create table tp_golf_private.invites (
 email text primary key check(email=lower(trim(email))),
 display_name text not null check(length(display_name) between 1 and 60),
 role text not null default 'member' check(role in ('admin','member')),
 active boolean not null default true, created_at timestamptz not null default now()
);
create table tp_golf_private.members (
 user_id uuid primary key references auth.users(id) on delete restrict,
 email text not null unique, display_name text not null check(length(display_name) between 1 and 60),
 role text not null check(role in ('admin','member')), active boolean not null default true,
 created_at timestamptz not null default now()
);
create table tp_golf_private.courses (
 id text primary key, name text not null, active boolean not null default true
);
create table tp_golf_private.course_tees (
 course_id text not null references tp_golf_private.courses(id), tee text not null check(tee in ('blue','white','red')),
 pars smallint[] not null check(cardinality(pars)=18 and array_position(pars,null) is null),
 distances smallint[] not null check(cardinality(distances)=18 and array_position(distances,null) is null),
 primary key(course_id,tee)
);
create table tp_golf_private.settings (
 user_id uuid not null references tp_golf_private.members(user_id),
 course_id text not null references tp_golf_private.courses(id),
 values_json jsonb not null, updated_at timestamptz not null default now(),
 primary key(user_id,course_id)
);
create table tp_golf_private.rounds (
 id uuid primary key, course_id text not null references tp_golf_private.courses(id),
 owner_id uuid not null references tp_golf_private.members(user_id),
 played_on date not null, request_hash text not null, created_at timestamptz not null default now()
);
create table tp_golf_private.round_players (
 round_id uuid not null references tp_golf_private.rounds(id) on delete cascade,
 slot smallint not null check(slot between 1 and 4), user_id uuid references tp_golf_private.members(user_id),
 display_name text not null check(length(display_name) between 1 and 60), tee text not null check(tee in ('blue','white','red')),
 strokes smallint[] not null check(cardinality(strokes)=18 and array_position(strokes,null) is null),
 pars smallint[] not null check(cardinality(pars)=18 and array_position(pars,null) is null),
 primary key(round_id,slot), unique(round_id,user_id)
);
create index tp_round_players_user_idx on tp_golf_private.round_players(user_id,round_id);
create index tp_rounds_owner_date_idx on tp_golf_private.rounds(owner_id,played_on desc);
create index tp_rounds_course_idx on tp_golf_private.rounds(course_id);
create index tp_settings_course_idx on tp_golf_private.settings(course_id);
alter table tp_golf_private.invites enable row level security;
alter table tp_golf_private.members enable row level security;
alter table tp_golf_private.courses enable row level security;
alter table tp_golf_private.course_tees enable row level security;
alter table tp_golf_private.settings enable row level security;
alter table tp_golf_private.rounds enable row level security;
alter table tp_golf_private.round_players enable row level security;
revoke all on all tables in schema tp_golf_private from public,anon,authenticated;
insert into tp_golf_private.courses(id,name) values ('royal-west','Royal Melbourne · West'),('st-andrews-beach','St Andrews Beach · Gunnamatta');
insert into tp_golf_private.course_tees(course_id,tee,pars,distances) values
('royal-west','white',array[4,5,4,5,3,4,3,4,4,4,4,5,3,4,5,3,4,4]::smallint[],array[392,449,324,461,161,391,135,346,380,279,416,435,134,335,434,202,401,396]::smallint[]),
('royal-west','red',array[4,5,4,5,3,4,3,4,4,4,5,5,3,4,4,3,5,4]::smallint[],array[330,381,285,368,130,337,115,312,300,235,371,417,115,285,310,164,381,355]::smallint[]),
('st-andrews-beach','blue',array[5,4,4,3,4,3,4,4,4,4,3,4,4,4,4,3,5,4]::smallint[],array[497,279,405,197,387,169,377,332,339,384,147,389,457,276,361,197,477,404]::smallint[]),
('st-andrews-beach','white',array[5,4,4,3,4,3,4,4,4,4,3,4,4,4,4,3,5,4]::smallint[],array[452,262,364,184,358,125,349,332,327,366,147,346,426,276,328,182,430,373]::smallint[]),
('st-andrews-beach','red',array[5,4,4,3,4,3,4,4,4,4,3,4,4,4,4,3,5,4]::smallint[],array[399,237,337,133,313,104,311,281,312,311,136,298,318,256,241,133,381,327]::smallint[]);
-- Only the authenticated API wrapper can invoke this private dispatcher.
create function tp_golf_private.call(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); me tp_golf_private.members%rowtype; inv tp_golf_private.invites%rowtype;
 verified_email text; rid uuid; cid text; day date; item jsonb; pos integer; memberid uuid; nm text; t text;
 ps smallint[]; ss smallint[]; existing tp_golf_private.rounds%rowtype; hash text; result jsonb; tgt uuid; em text;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select lower(email) into verified_email from auth.users where id=uid and email_confirmed_at is not null;
 if verified_email is null then raise exception 'Verified email required' using errcode='42501'; end if;
 select * into me from tp_golf_private.members where user_id=uid;
 if not found then
  if p_action <> 'join' then raise exception 'Join required' using errcode='42501'; end if;
  select * into inv from tp_golf_private.invites where email=verified_email and active;
  if not found then raise exception 'Invite required' using errcode='42501'; end if;
  insert into tp_golf_private.members(user_id,email,display_name,role)
    values(uid,verified_email,inv.display_name,inv.role) returning * into me;
 end if;
 if not me.active then raise exception 'Membership suspended' using errcode='42501'; end if;
 if me.email<>verified_email then raise exception 'Email changed; contact administrator' using errcode='42501'; end if;
 if p_action in ('join','me') then
   return jsonb_build_object('id',uid,'name',me.display_name,'role',me.role);
 elsif p_action='roster' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',user_id,'name',display_name) order by display_name)
     from tp_golf_private.members where active),'[]'::jsonb);
 elsif p_action='courses' then
   return coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from tp_golf_private.courses c where active),'[]'::jsonb);
 elsif p_action='get_settings' then
   return coalesce((select jsonb_object_agg(course_id,values_json) from tp_golf_private.settings where user_id=uid),'{}'::jsonb);
 elsif p_action='save_settings' then
   cid:=p_payload->>'course'; item:=p_payload->'values';
   if jsonb_typeof(item)<>'object' or octet_length(item::text)>4096 or not exists(select 1 from tp_golf_private.courses where id=cid and active) then raise exception 'Invalid settings'; end if;
   insert into tp_golf_private.settings(user_id,course_id,values_json) values(uid,cid,item)
     on conflict(user_id,course_id) do update set values_json=excluded.values_json,updated_at=now();
   return jsonb_build_object('ok',true);
 elsif p_action='save_round' then
   rid:=(p_payload->>'id')::uuid; cid:=p_payload->>'course'; day:=(p_payload->>'date')::date; hash:=md5(p_payload::text);
   if rid is null or day is null or day>current_date+1 or day<'1900-01-01'::date or
     not exists(select 1 from tp_golf_private.courses where id=cid and active) or
     jsonb_typeof(p_payload->'players') is distinct from 'array' or jsonb_array_length(p_payload->'players') not between 1 and 4 then raise exception 'Invalid round'; end if;
   -- Serialize duplicate submissions from an offline retry.
   perform pg_advisory_xact_lock(hashtextextended(rid::text,0));
   select * into existing from tp_golf_private.rounds where id=rid;
   if found then
     if existing.owner_id=uid and existing.request_hash=hash then return jsonb_build_object('id',rid,'duplicate',true); end if;
     raise exception 'Round ID already used or changed' using errcode='42501';
   end if;
   insert into tp_golf_private.rounds(id,course_id,owner_id,played_on,request_hash) values(rid,cid,uid,day,hash);
   pos:=0;
   for item in select value from jsonb_array_elements(p_payload->'players') loop
     pos:=pos+1; memberid:=nullif(item->>'user_id','')::uuid; nm:=trim(item->>'name'); t:=item->>'tee';
     if memberid is not null then
       select display_name into nm from tp_golf_private.members where user_id=memberid and active;
       if not found then raise exception 'Unknown or inactive member'; end if;
     end if;
     if nm is null or length(nm) not between 1 and 60 then raise exception 'Invalid player'; end if;
     select pars into ps from tp_golf_private.course_tees where course_id=cid and tee=t;
     if not found then raise exception 'Invalid tee'; end if;
     if jsonb_typeof(item->'scores') is distinct from 'array' or jsonb_array_length(item->'scores')<>18 then raise exception '18 scores required'; end if;
     if exists(select 1 from jsonb_array_elements(item->'scores') e where jsonb_typeof(e) is distinct from 'number' or e::text !~ '^[1-9][0-9]?$') then raise exception 'Score must be integer 1-99'; end if;
     select array_agg((e.value #>> '{}')::smallint order by e.ordinality) into ss from jsonb_array_elements(item->'scores') with ordinality e;
     insert into tp_golf_private.round_players(round_id,slot,user_id,display_name,tee,strokes,pars) values(rid,pos,memberid,nm,t,ss,ps);
   end loop;
   return jsonb_build_object('id',rid,'duplicate',false);
 elsif p_action='history' then
   select coalesce(jsonb_agg(to_jsonb(hist) order by hist.played_on desc,hist.created_at desc),'[]'::jsonb) into result from (
     select r.id,r.course_id,c.name course_name,r.played_on,r.owner_id,r.created_at,
      (select jsonb_agg(jsonb_build_object('slot',p.slot,'user_id',p.user_id,'name',p.display_name,'tee',p.tee,'scores',p.strokes,'pars',p.pars) order by p.slot)
       from tp_golf_private.round_players p where p.round_id=r.id) players
     from tp_golf_private.rounds r join tp_golf_private.courses c on c.id=r.course_id
     where (me.role='admin' or r.owner_id=uid or exists(select 1 from tp_golf_private.round_players rp where rp.round_id=r.id and rp.user_id=uid))
       and (coalesce(p_payload->>'mine','false')<>'true' or exists(select 1 from tp_golf_private.round_players rp where rp.round_id=r.id and rp.user_id=uid))
     order by r.played_on desc,r.created_at desc limit 100 offset greatest(0,least(10000,coalesce((p_payload->>'offset')::int,0)))
   ) hist; return result;
 elsif p_action='rename_self' then
   nm:=trim(p_payload->>'name'); if nm is null or length(nm) not between 1 and 60 then raise exception 'Invalid name'; end if;
   update tp_golf_private.members set display_name=nm where user_id=uid; return jsonb_build_object('ok',true);
 elsif p_action in ('admin_members','admin_invite','admin_status','admin_link') then
   if me.role<>'admin' then raise exception 'Admin required' using errcode='42501'; end if;
   if p_action='admin_members' then
     return coalesce((select jsonb_agg(jsonb_build_object('email',i.email,'name',coalesce(m.display_name,i.display_name),'role',i.role,'active',coalesce(m.active,i.active),'id',m.user_id) order by i.display_name)
       from tp_golf_private.invites i left join tp_golf_private.members m on m.email=i.email),'[]'::jsonb);
   elsif p_action='admin_invite' then
     em:=lower(trim(p_payload->>'email')); nm:=trim(p_payload->>'name');
     if em is null or em!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(em)>254 or nm is null or length(nm) not between 1 and 60 then raise exception 'Invalid invitation'; end if;
     insert into tp_golf_private.invites(email,display_name) values(em,nm) on conflict(email) do nothing;
     return jsonb_build_object('ok',true);
   elsif p_action='admin_status' then
     em:=lower(trim(p_payload->>'email'));
     if exists(select 1 from tp_golf_private.invites where email=em and role='admin') then raise exception 'Cannot suspend administrator'; end if;
     update tp_golf_private.invites set active=(p_payload->>'active')::boolean where email=em;
     if not found then raise exception 'Unknown invitation'; end if;
     update tp_golf_private.members set active=(p_payload->>'active')::boolean where email=em;
     return jsonb_build_object('ok',true);
   else
     rid:=(p_payload->>'round_id')::uuid; pos:=(p_payload->>'slot')::integer; tgt:=(p_payload->>'user_id')::uuid;
     if not exists(select 1 from tp_golf_private.members where user_id=tgt and active) then raise exception 'Unknown member'; end if;
     update tp_golf_private.round_players set user_id=tgt where round_id=rid and slot=pos and user_id is null;
     if not found then raise exception 'Guest not found or already linked'; end if;
     return jsonb_build_object('ok',true);
   end if;
 end if;
 raise exception 'Unknown action';
end $$;
revoke all on function tp_golf_private.call(text,jsonb) from public,anon,authenticated;
grant execute on function tp_golf_private.call(text,jsonb) to authenticated;
create function public.tp_golf_call(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select tp_golf_private.call(p_action,p_payload)
$$;
revoke all on function public.tp_golf_call(text,jsonb) from public,anon,authenticated;
grant execute on function public.tp_golf_call(text,jsonb) to authenticated;
commit;
