const {createHmac,randomUUID,timingSafeEqual}=require('node:crypto');
const cookieName='__Host-nalssi-anon';
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
function sign(body){return createHmac('sha256',process.env.SESSION_KEY).update('nalssi/v2/'+body).digest('base64url')}
function identity(req){
 const value=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(!value)return null;
 const [uid,exp,sig,...rest]=value.split('.');
 return !rest.length&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uid)&&Number(exp)>Date.now()&&equal(sig,sign(uid+'.'+exp))?uid:null;
}
function session(req,res){
 const uid=identity(req)||randomUUID(),age=365*86400,body=uid+'.'+(Date.now()+age*1000);
 res.setHeader('Set-Cookie',cookieName+'='+body+'.'+sign(body)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age);
 return uid;
}
module.exports={equal,identity,session};
