-- All synthetic test data is rolled back. Never run the mail endpoint during this test.
begin;
insert into auth.users(id,email,email_confirmed_at,created_at,updated_at) values
('00000000-0000-4999-8000-000000000001','tp-social-a@example.invalid',now(),now(),now()),
('00000000-0000-4999-8000-000000000002','tp-social-b@example.invalid',now(),now(),now()),
('00000000-0000-4999-8000-000000000003','tp-social-c@example.invalid',now(),now(),now());
insert into tp_golf_private.members(user_id,email,display_name,role) values
('00000000-0000-4999-8000-000000000001','tp-social-a@example.invalid','테스트가','member'),
('00000000-0000-4999-8000-000000000002','tp-social-b@example.invalid','테스트나','member'),
('00000000-0000-4999-8000-000000000003','tp-social-c@example.invalid','테스트다','member');
set local role authenticated;
do $$
declare a uuid:='00000000-0000-4999-8000-000000000001'; b uuid:='00000000-0000-4999-8000-000000000002'; c uuid:='00000000-0000-4999-8000-000000000003'; rid uuid:='00000000-0000-4999-8000-000000001001'; p jsonb; r jsonb; blocked boolean; scores jsonb:=to_jsonb(array_fill(4,array[18]));
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 if jsonb_array_length(public.tp_golf_call('roster'))<>1 then raise exception 'roster initial'; end if;
 if jsonb_array_length(public.tp_golf_call('members_search','{"query":"테스트"}'))<>2 then raise exception 'search'; end if;
 p:=jsonb_build_object('id',rid,'course','royal-west','date',current_date,'players',jsonb_build_array(jsonb_build_object('user_id',a,'tee','white','scores',scores),jsonb_build_object('user_id',b,'tee','white','scores',scores)));
 blocked:=false; begin perform public.tp_golf_call('save_round',p); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'nonfriend save bypass'; end if;
 perform public.tp_golf_call('friend_request',jsonb_build_object('id',b));
 blocked:=false; begin perform public.tp_golf_call('friend_accept',jsonb_build_object('id',b)); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'self accept bypass'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if jsonb_array_length(public.tp_golf_call('friend_list'))<>1 then raise exception 'incoming request missing'; end if;
 perform public.tp_golf_call('friend_accept',jsonb_build_object('id',a));
 if jsonb_array_length(public.tp_golf_call('roster'))<>2 then raise exception 'friend roster'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.tp_golf_call('save_round',p);
 if jsonb_array_length(public.tp_golf_call('history'))<>1 then raise exception 'owner history'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if jsonb_array_length(public.tp_golf_call('history'))<>0 then raise exception 'premature history'; end if;
 r:=public.tp_golf_call('pending_rounds');
 if jsonb_array_length(r)<>1 or jsonb_array_length(r->0->'players')<>1 then raise exception 'pending privacy'; end if;
 perform public.tp_golf_call('round_correction',jsonb_build_object('round_id',rid,'message','1번홀 수정'));
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.tp_golf_call('round_revise',jsonb_build_object('round_id',rid,'slot',2,'scores',to_jsonb(array_fill(5,array[18]))));
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.tp_golf_call('round_approve',jsonb_build_object('round_id',rid));
 r:=public.tp_golf_call('history','{"mine":true}');
 if jsonb_array_length(r)<>1 or jsonb_array_length(r->0->'players')<>2 or (r->0->'players'->1->'scores'->>0)::int<>5 then raise exception 'approved history'; end if;
 perform public.tp_golf_call('friend_remove',jsonb_build_object('id',a));
 if jsonb_array_length(public.tp_golf_call('history'))<>1 then raise exception 'historical access lost'; end if;
 if jsonb_array_length(public.tp_golf_call('roster'))<>1 then raise exception 'removed friend roster'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 if jsonb_array_length(public.tp_golf_call('history'))<>0 or jsonb_array_length(public.tp_golf_call('pending_rounds'))<>0 then raise exception 'unrelated record leak'; end if;
 blocked:=false; begin perform public.tp_golf_mail_claim(c); exception when insufficient_privilege then blocked:=true; end;
 if not blocked then raise exception 'mail claim exposed'; end if;
end $$;
reset role;
select 'PASS — friendship, authorization, approval, correction, history and mail permissions' as result;
rollback;
