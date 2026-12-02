const REPO = "PDFly-source/ARTIFEX-Studio";
const TTL = 86400;
const MAX = 20 * 1024 * 1024;
const cors = {
  "Access-Control-Allow-Origin": "https://pdfly-source.github.io",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Job-Token",
  "Access-Control-Max-Age": "86400",
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
function constantTimeEqual(a,b){ if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false; let diff=0; for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i); return diff===0; }
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
function validId(id){return /^[0-9a-f-]{36}$/i.test(id||"");}
export default {
 async fetch(req, env) {
  if(req.method==="OPTIONS") return new Response(null,{headers:cors});
  const u=new URL(req.url), p=u.pathname.split("/").filter(Boolean);
  try {
   if(p[0]==="health" && req.method==="GET") return json({ok:true,service:"ARTIFEX APK Builder",storage:"Workers KV temporary",r2:false});
   if(p[0]==="jobs" && p.length===1 && req.method==="POST") {
    if(req.headers.get("Origin")!=="https://pdfly-source.github.io") return json({error:"Origin not allowed"},403);
    if(!env.WORKER_SHARED_SECRET || !env.GITHUB_TOKEN) return json({error:"APK builder secrets are not configured"},503);
    const len=Number(req.headers.get("content-length")||0);
    if(len>MAX) return json({error:"Selected artifact package exceeds 20 MiB upload limit."},413);
    const bytes=await req.arrayBuffer();
    if(!bytes.byteLength || bytes.byteLength>MAX) return json({error:"Invalid or oversized package"},413);
    const type=req.headers.get("content-type")||"";
    if(!type.includes("zip") && !type.includes("octet-stream")) return json({error:"Upload must be a ZIP package"},415);
    const id=crypto.randomUUID(), token=crypto.randomUUID()+crypto.randomUUID();
    const expires=Date.now()+TTL*1000;
    await env.APK_TEMP.put("job:"+id+":input",bytes,{expirationTtl:TTL});
    await env.APK_TEMP.put("job:"+id+":meta",JSON.stringify({id,status:"queued",createdAt:Date.now(),expires,tokenHash:await sign(token,env.WORKER_SHARED_SECRET)}),{expirationTtl:TTL});
    const dispatch=await fetch("https://api.github.com/repos/"+REPO+"/actions/workflows/android-apk.yml/dispatches",{method:"POST",headers:{Authorization:"Bearer "+env.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json","User-Agent":"ARTIFEX-APK-Builder"},body:JSON.stringify({ref:"main",inputs:{job_id:id}})});
    if(!dispatch.ok){await env.APK_TEMP.delete("job:"+id+":input");await env.APK_TEMP.delete("job:"+id+":meta");return json({error:"GitHub could not start the build",status:dispatch.status},502);}
    return json({jobId:id,jobToken:token,status:"queued",expiresAt:expires},202);
   }
   if(p[0]==="jobs" && validId(p[1]) && p.length===2 && req.method==="GET") {
    const meta=await env.APK_TEMP.get("job:"+p[1]+":meta","json");
    if(!meta)return json({error:"Job expired or not found"},404);
    if(!meta.tokenHash || !constantTimeEqual(meta.tokenHash, await sign(req.headers.get("X-Job-Token")||"", env.WORKER_SHARED_SECRET))) return json({error:"Invalid job token"},403);
    const has=!!await env.APK_TEMP.get("job:"+p[1]+":result");
    return json({jobId:p[1],status:has?"complete":meta.status,expiresAt:meta.expires,resultReady:has});
   }
   if(p[0]==="jobs" && validId(p[1]) && p[2]==="download" && req.method==="GET") {
    const result=await env.APK_TEMP.get("job:"+p[1]+":result");
    const meta=await env.APK_TEMP.get("job:"+p[1]+":meta","json");
    if(!meta || !meta.tokenHash || !constantTimeEqual(meta.tokenHash, await sign(req.headers.get("X-Job-Token")||"", env.WORKER_SHARED_SECRET))) return json({error:"Invalid job token"},403);
    if(!result)return json({error:"APK not ready or expired"},404);
    return new Response(result,{headers:{...cors,"Content-Type":"application/vnd.android.package-archive","Content-Disposition":'attachment; filename="artifex-app.apk"',"Cache-Control":"no-store"}});
   }
   if(p[0]==="runner" && p[1]==="input" && validId(u.searchParams.get("job"))) {
    if(!env.WORKER_SHARED_SECRET)return json({error:"Worker shared secret is not configured"},503);if(req.headers.get("Authorization")!=="Bearer "+env.WORKER_SHARED_SECRET)return json({error:"Unauthorized"},401);
    const id=u.searchParams.get("job"), input=await env.APK_TEMP.get("job:"+id+":input");
    if(!input)return json({error:"Input expired"},404);
    return new Response(input,{headers:{"Content-Type":"application/zip","Cache-Control":"no-store"}});
   }
   if(p[0]==="runner" && p[1]==="result" && validId(u.searchParams.get("job")) && req.method==="POST") {
    if(req.headers.get("Authorization")!=="Bearer "+env.WORKER_SHARED_SECRET)return json({error:"Unauthorized"},401);
    const id=u.searchParams.get("job"), bytes=await req.arrayBuffer();
    if(!bytes.byteLength||bytes.byteLength>MAX)return json({error:"Invalid APK size"},413);
    await env.APK_TEMP.put("job:"+id+":result",bytes,{expirationTtl:TTL});
    const old=await env.APK_TEMP.get("job:"+id+":meta","json");
    if(old)await env.APK_TEMP.put("job:"+id+":meta",JSON.stringify({...old,status:"complete"}),{expirationTtl:TTL});
    await env.APK_TEMP.delete("job:"+id+":input");
    return json({ok:true,jobId:id});
   }
   return json({error:"Not found"},404);
  } catch(e){return json({error:"Request failed",detail:String(e).slice(0,180)},500);}
 }
};