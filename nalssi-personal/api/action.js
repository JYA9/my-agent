const {equal,identity,session}=require('../lib/anonymous.cjs');
const {recommend,validate}=require('../lib/forecast.cjs');
const {db,rpc}=require('../lib/db.cjs');
const {morning,subscription,kstDay,testNotification}=require('../lib/morning.cjs');
const crypto=require('node:crypto');
module.exports=async function(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const op=req.query.op;
 try{
 if(req.method!=='POST')return res.status(405).end();
 const origin=req.headers.origin;
 if(origin&&origin!=='https://'+req.headers.host)return res.status(403).end();
 const b=req.body||{};
 if(op==='session'){
   if(origin!=='https://'+req.headers.host || !req.headers['content-type']?.startsWith('application/json'))return res.status(403).end();
   session(req,res);return res.json({ok:true});
 }
 if(op==='cron'){
 if(!equal(req.headers.authorization,'Bearer '+process.env.SCHEDULE_KEY)||!process.env.SCHEDULE_KEY)return res.status(403).end();
 return res.json(await morning())}
 const uid=identity(req);
 if(!uid)return res.status(401).json({error:'앱을 새로 열어 주세요.'});
 const filter='uid=eq.'+uid;
 if(op==='recommend')return res.json(await recommend(b));
 if(op==='state'){
 const [profiles,d]=await Promise.all([db('nalssi_profiles?'+filter),db('nalssi_mornings?'+filter+'&day=eq.'+kstDay(Date.now()))]);
 return res.json({settings:profiles[0]?.settings,history:profiles[0]?.history||[],daily:d[0]?.result,vapid:process.env.VAPID_PUBLIC})}
 if(op==='settings'){await db('nalssi_profiles',{method:'POST',prefer:'resolution=merge-duplicates',data:{uid,settings:validate(b),active_at:new Date().toISOString()}})}
 else if(op==='choose'){
 if(!/^[0-9a-f-]{36}$/.test(b.id)||!b.record?.option?.name||!Array.isArray(b.record.option.items)||!Array.isArray(b.record.option.reasons)||JSON.stringify(b).length>24000)return res.status(400).end();
 await rpc('nalssi_profile_choose',{u:uid,r:{...b.record,id:b.id}})}
 else if(op==='subscribe'){const s=subscription(b);
 const id=crypto.createHash('sha256').update(s.endpoint).digest('hex');
 await db('nalssi_subscriptions',{method:'POST',prefer:'resolution=ignore-duplicates',data:{id,uid,subscription:s}});
 if(!(await db('nalssi_subscriptions?select=id&'+filter+'&id=eq.'+id)).length)return res.status(409).json({error:'기존 기기 구독을 해제한 뒤 다시 연결해 주세요.'})}
 else if(op==='test')return res.json(await testNotification(uid,b.endpoint));
 else return res.status(404).end();
 return res.json({ok:true});
 }catch(e){console.error('nalssi operation',op,e.status||502);return res.status(e.status||502).json({error:e.status===400||e.status===503?e.message:'요청을 처리하지 못했어요. 서버 연결과 예보 설정을 확인한 뒤 다시 시도해 주세요.'})}
};
