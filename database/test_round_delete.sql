begin;
insert into auth.users(id,email,email_confirmed_at,created_at,updated_at) values
('00000000-0000-4998-8000-000000000001','tp-delete-a@example.invalid',now(),now(),now()),
('00000000-0000-4998-8000-000000000002','tp-delete-b@example.invalid',now(),now(),now()),
('00000000-0000-4998-8000-000000000003','tp-delete-c@example.invalid',now(),now(),now()),
('00000000-0000-4998-8000-000000000004','tp-delete-d@example.invalid',now(),now(),now());
insert into tp_golf_private.members(user_id,email,display_name,role)
select id,email,'Test '||right(id::text,1),'member' from auth.users where email like 'tp-delete-%@example.invalid';
insert into tp_golf_private.friendships(low_id,high_id,requester,state)
select '00000000-0000-4998-8000-000000000001',id,'00000000-0000-4998-8000-000000000001','accepted' from auth.users where email like 'tp-delete-%@example.invalid' and right(id::text,1)<>'1';
set local role authenticated;
do $$
declare a uuid:='00000000-0000-4998-8000-000000000001'; b uuid:='00000000-0000-4998-8000-000000000002'; c uuid:='00000000-0000-4998-8000-000000000003'; d uuid:='00000000-0000-4998-8000-000000000004'; rid uuid:='00000000-0000-4998-8000-000000001001'; p jsonb; r jsonb; copyb uuid; copyc uuid; blocked boolean; scores jsonb:=to_jsonb(array_fill(4,array[18])); 
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 p:=jsonb_build_object('id',rid,'course','royal-west','date',current_date,'players',jsonb_build_array(jsonb_build_object('user_id',a,'tee','white','scores',scores),jsonb_build_object('user_id',b,'tee','red','scores',to_jsonb(array_fill(5,array[18]))),jsonb_build_object('user_id',c,'tee','white','scores',scores),jsonb_build_object('user_id',d,'tee','white','scores',scores)));
 perform public.tp_golf_call('save_round',p);
 perform set_config('request.jwt.claim.sub',b::text,true);
 blocked:=false; begin perform public.tp_golf_call('round_delete',jsonb_build_object('round_id',rid)); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'Non-owner delete bypass'; end if;
 perform public.tp_golf_call('round_approve',jsonb_build_object('round_id',rid));
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform public.tp_golf_call('round_approve',jsonb_build_object('round_id',rid));
 perform set_config('request.jwt.claim.sub',a::text,true);
 r:=public.tp_golf_call('round_delete',jsonb_build_object('round_id',rid));
 if (r->>'preserved')::int<>2 then raise exception 'Expected two preserved rounds'; end if;
 if jsonb_array_length(public.tp_golf_call('history'))<>0 or jsonb_array_length(public.tp_golf_call('pending_rounds'))<>0 then raise exception 'Original round remains'; end if;
 if not (public.tp_golf_call('deleted_round_ids') @> jsonb_build_array(rid)) then raise exception 'Missing tombstone'; end if;
 if (public.tp_golf_call('round_delete',jsonb_build_object('round_id',rid))->>'already_deleted')::boolean is distinct from true then raise exception 'Delete idempotence'; end if;
 if (public.tp_golf_call('save_round',p)->>'deleted')::boolean is distinct from true then raise exception 'Resurrection'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 r:=public.tp_golf_call('history','{"mine":true}');
 if jsonb_array_length(r)<>1 or jsonb_array_length(r->0->'players')<>3 or r->0->>'owner_id'<>b::text or r->0->'players'->0->>'user_id'<>b::text or (r->0->'players'->0->'scores'->>0)::int<>5 or r->0->'players'->0->>'tee'<>'red' or exists(select 1 from jsonb_array_elements(r->0->'players') x where x->>'user_id' is not null and x->>'user_id'<>b::text) then raise exception 'B record not preserved privately'; end if;
 copyb:=(r->0->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',c::text,true);
 r:=public.tp_golf_call('history','{"mine":true}');
 if jsonb_array_length(r)<>1 or r->0->>'owner_id'<>c::text or exists(select 1 from jsonb_array_elements(r->0->'players') x where x->>'user_id' is not null and x->>'user_id'<>c::text) then raise exception 'C record not preserved privately'; end if;
 copyc:=(r->0->>'id')::uuid;
 if copyb=copyc or copyb=rid or copyc=rid then raise exception 'Copies must be independent'; end if;
 perform set_config('request.jwt.claim.sub',d::text,true);
 if jsonb_array_length(public.tp_golf_call('history'))<>0 or jsonb_array_length(public.tp_golf_call('pending_rounds'))<>0 then raise exception 'Pending member gained data'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.tp_golf_call('round_delete',jsonb_build_object('round_id',copyb));
 perform set_config('request.jwt.claim.sub',c::text,true);
 if jsonb_array_length(public.tp_golf_call('history'))<>1 then raise exception 'Independent deletion affected C'; end if;
end $$;
reset role;
select 'PASS: owner-only, approved copies, privacy, pending removal, retry protection, independent deletion' result;
rollback;