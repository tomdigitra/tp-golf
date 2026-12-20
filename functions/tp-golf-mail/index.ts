// TP Golf only. Authenticated user can flush only their own queued notices.
// Secrets are set in Supabase Edge Functions; no credentials are returned or logged.
const origins = new Set([
 "https://tp-golf-v2.nutmegmaple131072.chatgpt.site",
 "https://tomdigitra.github.io",
]);
const e = (s: string) => Deno.env.get(s) || "";
const objKey = (s: string) => { try { return JSON.parse(e(s)).default || ""; } catch { return ""; } };
const esc = (x: unknown) => String(x ?? "").replace(/[&<>"']/g, s => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[s] || ""));
Deno.serve(async (req: Request) => {
 const origin = req.headers.get("origin") || "";
 const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
   "Access-Control-Allow-Origin":origins.has(origin)?origin:"https://tp-golf-v2.nutmegmaple131072.chatgpt.site",
   "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
   "Access-Control-Allow-Methods":"POST, OPTIONS"};
 const reply = (data: unknown, status=200) => new Response(JSON.stringify(data),{status,headers});
 if (req.method==="OPTIONS") return new Response(null,{status:204,headers});
 if (req.method!=="POST" || (origin && !origins.has(origin))) return reply({error:"Not allowed"},403);
 const auth = req.headers.get("authorization") || "";
 if (!auth.startsWith("Bearer ")) return reply({error:"Authentication required"},401);
 const base=e("SUPABASE_URL"), pub=objKey("SUPABASE_PUBLISHABLE_KEYS")||e("SUPABASE_ANON_KEY"),
       service=e("SUPABASE_SERVICE_ROLE_KEY"), serviceSecret=objKey("SUPABASE_SECRET_KEYS");
 try {
   const userRes=await fetch(base+"/auth/v1/user",{headers:{apikey:pub,Authorization:auth}});
   if(!userRes.ok)return reply({error:"Authentication required"},401);
   const user=await userRes.json();if(!user.id||!user.email_confirmed_at)return reply({error:"Verified email required"},403);
   const brevo=e("TP_GOLF_BREVO_API_KEY"), from=e("TP_GOLF_MAIL_FROM");
   if(!brevo||!from)return reply({configured:false,sent:0,failed:0});
   const rpc = async (name:string,payload:unknown) => {
     const h:Record<string,string>={"Content-Type":"application/json",apikey:serviceSecret||service};
     if(!serviceSecret)h.Authorization="Bearer "+service;
     const res=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:h,body:JSON.stringify(payload)});
     if(!res.ok)throw new Error("Queue operation failed");
     return await res.json().catch(()=>null);
   };
   const items=await rpc("tp_golf_mail_claim",{p_uid:user.id});
   let sent=0,failed=0;
   const app="https://tp-golf-v2.nutmegmaple131072.chatgpt.site/";
   for(const item of items||[]){
     const isFriend=item.kind==="friend";
     const subject=isFriend?"[TP 코스가이드] 새로운 1촌 신청":"[TP 코스가이드] 회원 초대";
     const action=isFriend?"1촌 신청 확인":"앱 열기";
     const link=app+(isFriend?"?friends=1":"");
     const msg=isFriend?esc(item.sender_name)+"님이 1촌 신청을 보냈습니다. 본인 계정으로 로그인 후 1촌 메뉴에서 승인 또는 거절하세요.":esc(item.sender_name)+"님이 TP 코스가이드 앱에 초대했습니다. 초대받은 이메일로 로그인하세요.";
     let ok=false;
     try {
       const result=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":brevo,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({
         sender:{name:"TP 코스가이드",email:from},to:[{email:item.recipient,name:item.recipient_name}],subject,
         htmlContent:"<html><body><p>"+esc(item.recipient_name)+"님, 안녕하세요.</p><p>"+msg+"</p><p><a href='"+link+"'>"+action+"</a></p><p>본인이 원하지 않는 신청은 무시하거나 앱에서 거절할 수 있습니다.</p></body></html>",
         headers:{"idempotencyKey":item.id}
       }),signal:AbortSignal.timeout(10000)});
       ok=result.ok;
     }catch{}
     await rpc("tp_golf_mail_finish",{p_id:item.id,p_sent:ok});
     if(ok)sent++;else failed++;
   }
   return reply({configured:true,sent,failed});
 }catch{return reply({error:"Email queue unavailable"},502);}
});
