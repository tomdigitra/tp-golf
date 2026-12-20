-- Additive migration for TP Golf only.
create table tp_golf_private.friendships (
  id uuid primary key default gen_random_uuid(),
  low_id uuid not null references tp_golf_private.members(user_id),
  high_id uuid not null references tp_golf_private.members(user_id),
  requester uuid not null references tp_golf_private.members(user_id),
  state text not null check(state in ('pending','accepted','rejected','cancelled','removed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(low_id,high_id), check(low_id<high_id and requester in (low_id,high_id))
);
create index tp_friend_high_idx on tp_golf_private.friendships(high_id);
alter table tp_golf_private.friendships enable row level security;
revoke all on tp_golf_private.friendships from public,anon,authenticated;
alter table tp_golf_private.round_players add column approval text not null default 'approved' check(approval in ('approved','pending','correction','rejected')),
 add column feedback text, add column reviewed_at timestamptz;
create table tp_golf_private.mail_outbox (
 id uuid primary key default gen_random_uuid(), sender_id uuid not null references tp_golf_private.members(user_id),
 recipient text not null, kind text not null check(kind in ('friend','invite')), friend_id uuid references tp_golf_private.friendships(id),
 recipient_name text not null, sender_name text not null, created_at timestamptz not null default now(),
 state text not null default 'queued' check(state in ('queued','sending','sent','cancelled')),
 attempts integer not null default 0, attempted_at timestamptz, sent_at timestamptz
);
create index tp_mail_sender_idx on tp_golf_private.mail_outbox(sender_id,state,created_at);
alter table tp_golf_private.mail_outbox enable row level security;
revoke all on tp_golf_private.mail_outbox from public,anon,authenticated;
-- The mail endpoint is service-role only; clients can only enqueue via the checked dispatcher.
create function public.tp_golf_mail_claim(p_uid uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not exists(select 1 from tp_golf_private.members where user_id=p_uid and active) then return '[]'::jsonb; end if;
 update tp_golf_private.mail_outbox o set state='cancelled' where o.sender_id=p_uid and o.state='queued' and
 ((o.kind='friend' and not exists(select 1 from tp_golf_private.friendships f join tp_golf_private.members m on m.user_id=case when f.low_id=p_uid then f.high_id else f.low_id end
 where f.id=o.friend_id and f.state='pending' and f.requester=p_uid and m.active and m.email=o.recipient)) or
 (o.kind='invite' and not exists(select 1 from tp_golf_private.invites i where i.email=o.recipient and i.active)));
 with pick as (
 select id from tp_golf_private.mail_outbox where sender_id=p_uid and attempts<5 and
 (state='queued' or (state='sending' and attempted_at<now()-interval '10 min'))
 and (attempted_at is null or attempted_at<now()-interval '1 min') order by created_at limit 10 for update skip locked
 ), changed as (
 update tp_golf_private.mail_outbox o set state='sending',attempts=o.attempts+1,attempted_at=now()
 from pick where o.id=pick.id returning o.id,o.recipient,o.kind,o.sender_name,o.recipient_name
 ) select coalesce(jsonb_agg(to_jsonb(changed)),'[]'::jsonb) into r from changed;
 return r;
end $$;
revoke all on function public.tp_golf_mail_claim(uuid) from public,anon,authenticated;
grant execute on function public.tp_golf_mail_claim(uuid) to service_role;
create function public.tp_golf_mail_finish(p_id uuid,p_sent boolean) returns void
language sql security definer set search_path='' as $$
 update tp_golf_private.mail_outbox set state=case when p_sent then 'sent' else 'queued' end,
 sent_at=case when p_sent then now() else null end where id=p_id and state='sending'
$$;
revoke all on function public.tp_golf_mail_finish(uuid,boolean) from public,anon,authenticated;
grant execute on function public.tp_golf_mail_finish(uuid,boolean) to service_role;

create or replace function tp_golf_private.call(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); me tp_golf_private.members%rowtype; inv tp_golf_private.invites%rowtype;
 verified_email text; rid uuid; cid text; day date; item jsonb; pos integer; memberid uuid; nm text; t text;
 ps smallint[]; ss smallint[]; existing tp_golf_private.rounds%rowtype; hash text; result jsonb; tgt uuid; em text;
 q text; target tp_golf_private.members%rowtype; fr tp_golf_private.friendships%rowtype; newstate text;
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
   return coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name) order by m.display_name)
     from tp_golf_private.members m where m.active and (m.user_id=uid or exists(select 1 from tp_golf_private.friendships f where f.low_id=least(uid,m.user_id) and f.high_id=greatest(uid,m.user_id) and f.state='accepted'))),'[]'::jsonb);
 elsif p_action='members_search' then
   q:=lower(trim(coalesce(p_payload->>'query','')));
   if length(q) not between 2 and 100 then raise exception 'Enter at least two characters'; end if;
   return coalesce((select jsonb_agg(to_jsonb(a)) from (
     select m.user_id id,m.display_name name,m.email,coalesce(f.state,'none') state,f.requester
     from tp_golf_private.members m left join tp_golf_private.friendships f on f.low_id=least(uid,m.user_id) and f.high_id=greatest(uid,m.user_id)
     where m.active and m.user_id<>uid and (position(q in lower(m.display_name))>0 or position(q in lower(m.email))>0)
     order by m.display_name,m.email limit 25) a),'[]'::jsonb);
 elsif p_action='friend_list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name,'email',m.email,'state',f.state,'requester',f.requester) order by m.display_name)
     from tp_golf_private.friendships f join tp_golf_private.members m on m.user_id=case when f.low_id=uid then f.high_id else f.low_id end
     where uid in (f.low_id,f.high_id) and f.state in ('pending','accepted') and m.active),'[]'::jsonb);
 elsif p_action in ('friend_request','friend_accept','friend_reject','friend_cancel','friend_remove') then
   tgt:=(p_payload->>'id')::uuid;
   if tgt is null or tgt=uid then raise exception 'Invalid member'; end if;
   select * into target from tp_golf_private.members where user_id=tgt and active;
   if not found then raise exception 'Member unavailable'; end if;
   perform pg_advisory_xact_lock(hashtextextended('tp_friend:'||least(uid,tgt)::text||greatest(uid,tgt)::text,0));
   select * into fr from tp_golf_private.friendships where low_id=least(uid,tgt) and high_id=greatest(uid,tgt) for update;
   if p_action='friend_request' then
     if fr.state in ('pending','accepted') then raise exception 'Already requested or connected'; end if;
     if fr.state='rejected' and fr.requester=uid and fr.updated_at>now()-interval '7 days' then raise exception 'Request declined; try after 7 days'; end if;
     if (select count(*) from tp_golf_private.mail_outbox where sender_id=uid and kind='friend' and created_at>now()-interval '24 hours')>=20 then raise exception 'Daily request limit reached'; end if;
     insert into tp_golf_private.friendships(low_id,high_id,requester,state) values(least(uid,tgt),greatest(uid,tgt),uid,'pending')
     on conflict(low_id,high_id) do update set requester=uid,state='pending',updated_at=now()
     returning * into fr;
     insert into tp_golf_private.mail_outbox(sender_id,recipient,kind,friend_id,recipient_name,sender_name) values(uid,target.email,'friend',fr.id,target.display_name,me.display_name);
   else
     if fr.id is null then raise exception 'Request not found'; end if;
     if p_action='friend_accept' and fr.state='pending' and fr.requester=tgt then newstate:='accepted';
     elsif p_action='friend_reject' and fr.state='pending' and fr.requester=tgt then newstate:='rejected';
     elsif p_action='friend_cancel' and fr.state='pending' and fr.requester=uid then newstate:='cancelled';
     elsif p_action='friend_remove' and fr.state='accepted' then newstate:='removed';
     else raise exception 'Action not allowed' using errcode='42501'; end if;
     update tp_golf_private.friendships set state=newstate,updated_at=now() where id=fr.id;
     update tp_golf_private.mail_outbox set state='cancelled' where friend_id=fr.id and state='queued';
   end if;
   return jsonb_build_object('ok',true);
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
   if nullif(p_payload->'players'->0->>'user_id','')::uuid is distinct from uid then raise exception 'Player 1 must be your account' using errcode='42501'; end if;
   insert into tp_golf_private.rounds(id,course_id,owner_id,played_on,request_hash) values(rid,cid,uid,day,hash);
   pos:=0;
   for item in select value from jsonb_array_elements(p_payload->'players') loop
     pos:=pos+1; memberid:=nullif(item->>'user_id','')::uuid; nm:=trim(item->>'name'); t:=item->>'tee';
     if memberid is not null then
       if memberid<>uid then
         perform 1 from tp_golf_private.friendships where low_id=least(uid,memberid) and high_id=greatest(uid,memberid) and state='accepted' for share;
         if not found then raise exception 'Friendship required; reconnect or use a guest' using errcode='42501'; end if;
       end if;
       select display_name into nm from tp_golf_private.members where user_id=memberid and active;
       if not found then raise exception 'Unknown or inactive member'; end if;
     end if;
     if nm is null or length(nm) not between 1 and 60 then raise exception 'Invalid player'; end if;
     select pars into ps from tp_golf_private.course_tees where course_id=cid and tee=t;
     if not found then raise exception 'Invalid tee'; end if;
     if jsonb_typeof(item->'scores') is distinct from 'array' or jsonb_array_length(item->'scores')<>18 then raise exception '18 scores required'; end if;
     if exists(select 1 from jsonb_array_elements(item->'scores') e where jsonb_typeof(e) is distinct from 'number' or e::text !~ '^[1-9][0-9]?$') then raise exception 'Score must be integer 1-99'; end if;
     select array_agg((e.value #>> '{}')::smallint order by e.ordinality) into ss from jsonb_array_elements(item->'scores') with ordinality e;
     insert into tp_golf_private.round_players(round_id,slot,user_id,display_name,tee,strokes,pars,approval) values(rid,pos,memberid,nm,t,ss,ps,case when memberid is null or memberid=uid then 'approved' else 'pending' end);
   end loop;
   return jsonb_build_object('id',rid,'duplicate',false);
 elsif p_action in ('history','pending_rounds') then
   select coalesce(jsonb_agg(to_jsonb(hist) order by hist.played_on desc,hist.created_at desc),'[]'::jsonb) into result from (
     select r.id,r.course_id,c.name course_name,r.played_on,r.owner_id,r.created_at,
      (select jsonb_agg(jsonb_build_object('slot',p.slot,'user_id',p.user_id,'name',p.display_name,'tee',p.tee,'scores',p.strokes,'pars',p.pars,'approval',p.approval,'feedback',case when r.owner_id=uid or p.user_id=uid then p.feedback else null end) order by p.slot)
       from tp_golf_private.round_players p where p.round_id=r.id and
       (r.owner_id=uid or p.user_id=uid or (p.approval='approved' and rp.approval='approved'))) players
     from tp_golf_private.rounds r join tp_golf_private.courses c on c.id=r.course_id
     left join tp_golf_private.round_players rp on rp.round_id=r.id and rp.user_id=uid
     where (case when p_action='pending_rounds' then
       (rp.approval in ('pending','correction','rejected') or (r.owner_id=uid and exists(select 1 from tp_golf_private.round_players x where x.round_id=r.id and x.approval<>'approved')))
       else (rp.approval='approved' or (coalesce(p_payload->>'mine','false')<>'true' and r.owner_id=uid)) end)
     order by r.played_on desc,r.created_at desc limit 100 offset greatest(0,least(10000,coalesce((p_payload->>'offset')::int,0)))
   ) hist; return result;
 elsif p_action in ('round_approve','round_correction','round_reject') then
   rid:=(p_payload->>'round_id')::uuid;
   if p_action='round_approve' then newstate:='approved'; nm:=null;
   elsif p_action='round_correction' then newstate:='correction'; nm:=trim(coalesce(p_payload->>'message','')); if length(nm) not between 1 and 300 then raise exception 'Enter a correction message'; end if;
   else newstate:='rejected'; nm:=null; end if;
   update tp_golf_private.round_players set approval=newstate,feedback=nm,reviewed_at=now()
   where round_id=rid and user_id=uid and approval='pending' and exists(select 1 from tp_golf_private.rounds where id=rid and owner_id<>uid);
   if not found then raise exception 'No pending score for you' using errcode='42501'; end if;
   return jsonb_build_object('ok',true);
 elsif p_action='round_revise' then
   rid:=(p_payload->>'round_id')::uuid; pos:=(p_payload->>'slot')::integer;
   if jsonb_typeof(p_payload->'scores') is distinct from 'array' or jsonb_array_length(p_payload->'scores')<>18 then raise exception '18 scores required'; end if;
   if exists(select 1 from jsonb_array_elements(p_payload->'scores') e where jsonb_typeof(e) is distinct from 'number' or e::text !~ '^[1-9][0-9]?$') then raise exception 'Score must be integer 1-99'; end if;
   select array_agg((e.value #>> '{}')::smallint order by e.ordinality) into ss from jsonb_array_elements(p_payload->'scores') with ordinality e;
   update tp_golf_private.round_players set strokes=ss,approval='pending',feedback=null,reviewed_at=null
   where round_id=rid and slot=pos and approval='correction' and exists(select 1 from tp_golf_private.rounds where id=rid and owner_id=uid);
   if not found then raise exception 'No score correction requested' using errcode='42501'; end if;
   return jsonb_build_object('ok',true);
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
     if (select count(*) from tp_golf_private.mail_outbox where sender_id=uid and kind='invite' and created_at>now()-interval '24 hours')>=20 then raise exception 'Daily invitation limit reached'; end if;
     if exists(select 1 from tp_golf_private.invites where email=em and active) and not exists(select 1 from tp_golf_private.members where email=em) and not exists(select 1 from tp_golf_private.mail_outbox where recipient=em and kind='invite' and created_at>now()-interval '10 min') then
       insert into tp_golf_private.mail_outbox(sender_id,recipient,kind,recipient_name,sender_name) select uid,email,'invite',display_name,me.display_name from tp_golf_private.invites where email=em;
     end if;
     return jsonb_build_object('ok',true);
   elsif p_action='admin_status' then
     em:=lower(trim(p_payload->>'email'));
     if exists(select 1 from tp_golf_private.invites where email=em and role='admin') then raise exception 'Cannot suspend administrator'; end if;
     update tp_golf_private.invites set active=(p_payload->>'active')::boolean where email=em;
     if not found then raise exception 'Unknown invitation'; end if;
     update tp_golf_private.members set active=(p_payload->>'active')::boolean where email=em;
     return jsonb_build_object('ok',true);
   else
     raise exception 'Guest linking requires participant consent; create a new shared round' using errcode='42501';
   end if;
 end if;
 raise exception 'Unknown action';
end $$;
