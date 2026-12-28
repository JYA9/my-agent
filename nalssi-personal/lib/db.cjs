async function db(path, {method='GET',data,prefer}={}) {
  const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key}=process.env;
  if (!url || !key) throw Object.assign(Error('서버 저장소 연결을 기다리고 있어요.'),{status:503});
  const headers={apikey:key,'Content-Type':'application/json'};
  if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
  if(prefer)headers.Prefer=prefer;
  const res=await fetch(new URL('/rest/v1/'+path,url),{method,headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Object.assign(Error('서버 저장소 설정을 확인해 주세요.'),{status:503});
  const body=await res.text();return body?JSON.parse(body):null;
}
const rpc=(name,data)=>db('rpc/'+name,{method:'POST',data});
module.exports={db,rpc};
