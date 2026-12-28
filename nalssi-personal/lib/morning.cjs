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
async function sendOutfitPush(device, result, title, tag, ttl) {
 const target = subscription(device.subscription);
 const subject = process.env.MET_CONTACT;
 push.setVapidDetails(subject.includes('@') && !subject.startsWith('https:') ? 'mailto:' + subject : subject,
   process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
 const body = [result.city, ...result.options[0].items].join(' · ');
 const topic = crypto.createHash('sha256').update(tag).digest('base64url').slice(0, 32);
 await push.sendNotification(target, JSON.stringify({ title, body, tag }), { TTL: ttl, timeout: 6000, topic });
}

async function testNotification(uid, endpoint) {
 if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 4096) return { devices: 0 };
 const id = crypto.createHash('sha256').update(endpoint).digest('hex');
 const deviceFilter = 'uid=eq.' + uid + '&id=eq.' + id;
 const [device] = await db('nalssi_subscriptions?select=subscription&' + deviceFilter);
 if (!device) return { devices: 0 };

 const key = 'test-push:' + uid;
 const token = crypto.randomUUID();
 if (!await rpc('nalssi_claim', { key_name: key, claim_token: token, seconds: 25 })) {
   return { skipped: 'cooldown' };
 }

 let sent = false;
 try {
   const [saved] = await db('nalssi_profiles?select=settings&uid=eq.' + uid);
   if (!saved?.settings) throw Object.assign(Error('먼저 앱에서 설정을 저장해 주세요.'), { status: 400 });
   const result = await recommend(saved.settings);
   try {
     await sendOutfitPush(device, result, 'nalssi · 테스트 추천', 'test-' + token, 60);
     sent = true;
     return { sent: 1, devices: 1, result };
   } catch (error) {
     if (error.statusCode === 404 || error.statusCode === 410) {
       await db('nalssi_subscriptions?' + deviceFilter, { method: 'DELETE' });
       return { devices: 0, result };
     }
     console.error('nalssi test push failed', error.statusCode || error.name);
     return { failed: 1, devices: 1, result };
   }
 } finally {
   if (!sent) await db('nalssi_claims?k=eq.' + encodeURIComponent(key) + '&token=eq.' + token, { method: 'DELETE' });
 }
}

async function morning({uid,now=Date.now()}={}){
 const shifted=new Date(now+9*3600000);
 if(shifted.getUTCHours()!==5)return {skipped:'outside-window'};
 if(!uid){
   const profiles=await db('nalssi_profiles?select=uid&settings=not.is.null&order=uid');
   let sent=0,failed=0;
   for(const profile of profiles){try{const r=await morning({uid:profile.uid,now});sent+=r.sent||0;failed+=r.failed||0}catch{failed++}}
   return {sent,failed,profiles:profiles.length};
 }
 const filter='uid=eq.'+uid;
 const day=kstDay(now), token=crypto.randomUUID(),key='morning:'+day+':'+uid;
 if(!await rpc('nalssi_claim',{key_name:key,claim_token:token,seconds:90}))return {skipped:'already claimed'};
 try{
 const saved=(await db('nalssi_profiles?'+filter))[0];
 if(!saved)throw Error('먼저 앱에서 설정을 저장해 주세요.');
 let result=(await db('nalssi_mornings?'+filter+'&day=eq.'+day))[0]?.result;
 if(!result){result={...await recommend(saved.settings),settings:saved.settings};await db('nalssi_mornings',{method:'POST',data:{uid,day,result}})}
 const devices=await db('nalssi_subscriptions?select=id,subscription&'+filter);
 let sent=0,failed=0;
 for(const device of devices){
 const k=key+':'+device.id,t=crypto.randomUUID();
 if(!await rpc('nalssi_claim',{key_name:k,claim_token:t,seconds:90}))continue;
 const path='nalssi_claims?k=eq.'+encodeURIComponent(k)+'&token=eq.'+t;
 try{
 await sendOutfitPush(device,result,'nalssi · 오늘의 옷차림',k,3600);
 await db(path,{method:'PATCH',data:{done:true}});sent++;
 }catch(e){if([404,410].includes(e.statusCode))await db('nalssi_subscriptions?'+filter+'&id=eq.'+device.id,{method:'DELETE'});else failed++}
 }
 return {day,sent,failed,devices:devices.length};
 }finally{
 await db('nalssi_claims?k=eq.'+encodeURIComponent(key)+'&token=eq.'+token,{method:'DELETE'});
 }
}
module.exports={morning,subscription,kstDay,testNotification};
