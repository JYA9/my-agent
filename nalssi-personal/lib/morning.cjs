const crypto=require('node:crypto');
const push=require('web-push');
const {db,rpc}=require('./db.cjs');
const {recommend}=require('./forecast.cjs');
const kstDay=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const pushHosts=['fcm.googleapis.com','web.push.apple.com','push.services.mozilla.com'];
function subscription(s){
  const u=new URL(s.endpoint);
  if(u.protocol!=='https:'||u.port||u.username||u.password||!pushHosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))||Buffer.from(s.keys?.auth||'','base64url').length!==16||Buffer.from(s.keys?.p256dh||'','base64url').length!==65)throw Object.assign(Error('이 기기의 알림 구독을 확인해 주세요.'),{status:400});
  return {endpoint:u.href,keys:{auth:s.keys.auth,p256dh:s.keys.p256dh}};
}
async function morning({test=false,uid,now=Date.now()}={}){
 const shifted=new Date(now+9*3600000);
 if(!test&&shifted.getUTCHours()!==5)return {skipped:'outside-window'};
 if(!uid){
   const profiles=await db('nalssi_profiles?select=uid&settings=not.is.null&order=uid');
   let sent=0,failed=0;
   for(const profile of profiles){try{const r=await morning({uid:profile.uid,now});sent+=r.sent||0;failed+=r.failed||0}catch{failed++}}
   return {sent,failed,profiles:profiles.length};
 }
 const filter='uid=eq.'+uid;
 const day=kstDay(now), token=crypto.randomUUID(),key=(test?'demo:':'morning:')+day+':'+uid;
 if(!await rpc('nalssi_claim',{key_name:key,claim_token:token,seconds:90}))return {skipped:'already claimed'};
 try{
 const saved=(await db('nalssi_profiles?'+filter))[0];
 if(!saved)throw Error('먼저 앱에서 설정을 저장해 주세요.');
 let result=test?null:(await db('nalssi_mornings?'+filter+'&day=eq.'+day))[0]?.result;
 if(!result){result={...await recommend(saved.settings),settings:saved.settings};if(!test)await db('nalssi_mornings',{method:'POST',data:{uid,day,result}})}
 const devices=await db('nalssi_subscriptions?select=id,subscription&'+filter);
 let sent=0,failed=0;
 for(const device of devices){
 const k=key+':'+device.id,t=crypto.randomUUID();
 if(!await rpc('nalssi_claim',{key_name:k,claim_token:t,seconds:90}))continue;
 const path='nalssi_claims?k=eq.'+encodeURIComponent(k)+'&token=eq.'+t;
 try{
 const s=subscription(device.subscription);
 const subject=process.env.MET_CONTACT;
 push.setVapidDetails(subject.includes('@')&&!subject.startsWith('https:')?'mailto:'+subject:subject,process.env.VAPID_PUBLIC,process.env.VAPID_PRIVATE);
 const msg={title:test?'nalssi · 테스트 추천':'nalssi · 오늘의 옷차림',body:result.city+' · '+result.options[0].items.join(' · '),tag:k};
 await push.sendNotification(s,JSON.stringify(msg),{TTL:3600,timeout:6000,topic:crypto.createHash('sha256').update(k).digest('base64url').slice(0,32)});
 await db(path,{method:'PATCH',data:{done:true}});sent++;
 }catch(e){if([404,410].includes(e.statusCode))await db('nalssi_subscriptions?'+filter+'&id=eq.'+device.id,{method:'DELETE'});else failed++}
 }
 return {day,sent,failed,devices:devices.length,result:test?result:undefined};
 }finally{
 await db('nalssi_claims?k=eq.'+encodeURIComponent(key)+'&token=eq.'+token,{method:'DELETE'});
 }
}
module.exports={morning,subscription,kstDay};
