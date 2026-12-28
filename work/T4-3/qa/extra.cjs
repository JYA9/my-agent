const {a,norm,raw,T,H}=require('./a.cjs')
const {fetchForecast,buildOptions}=require('../../../server')
const options=f=>buildOptions(f,3,'soft','masculine')
a.throws(()=>norm(raw(20,undefined,T-21*H)),{code:'NO_FORECAST'})
a.throws(()=>norm(raw(3,()=>({temp:null,wind:null,mm:null}))),{code:'NO_FORECAST'})
const g=raw(25,i=>({temp:i===12?0:26}));g.properties.timeseries.splice(4,1)
a.equal(norm(g).summary.low,0);a.equal(options(norm(g)).length,3)
for(const i of [0,16]){
const f=norm(raw(26,j=>({mm:i===j?4:j===2?1:0})),T+H/2)
a.equal(f.rainAmount,null);a.equal(f.rain.known_amount_mm,1);a.ok(options(f).every(o=>o.items.includes('우산')))
}
const eight=norm(raw(8,undefined,T+H/2),T+H/2)
a.equal(Date.parse(eight.coverage.recommended.actual.end_utc),T+8.5*H)
a.equal(options(eight).length,3)
const dry=norm(raw()),cold=norm(raw(36,i=>({temp:i?-10:26})))
a.notDeepEqual(options(dry),options(cold))
for(const f of ['masculine','feminine','unisex'])for(const s of ['plain','soft','dressed'])for(let i=1;i<=5;i++){
let opts=buildOptions(cold,i,s,f)
a.equal(opts.length,3);a.ok(opts.every(o=>o.items.includes('목도리')&&o.reasons.every(Boolean)))
}
console.log('partial + 45 settings PASS')
let t=T,calls=0; Date.now=()=>t
global.fetch=async(url,{headers})=>{
a.match(headers['User-Agent'],/outfit-app/)
if(++calls===1)return Response.json(raw(),{headers:{'cache-control':'max-age=30','last-modified':new Date(T-H).toUTCString(),expires:new Date(T+4*H).toUTCString()}})
a.equal(headers['If-Modified-Since'],new Date(T-H).toUTCString());return new Response(null,{status:304})}
;(async()=>{
await Promise.all([fetchForecast(2,3),fetchForecast(2,3)])
t+=3*H;await fetchForecast(2,3);a.equal(calls,1)
t+=H;let f=await fetchForecast(2,3);a.equal(calls,2);a.equal(f.first_forecast_time,new Date(t).toISOString())
console.log('concurrent, Expires, 304 PASS')
})()
