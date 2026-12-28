const {normalize,fetchForecast}=require('../../../server'),a=require('node:assert/strict')
const H=36e5,T=Date.parse('2026-01-01T05:00:00+09:00'),iso=t=>new Date(t).toISOString()
function raw(n=36,fn=()=>({}),start=T){
return {properties:{timeseries:Array.from({length:n},(_,i)=>{
const {temp=26,wind=3,symbol='clearsky_day',mm=0,feel=null}=fn(i)
return {time:iso(start+i*H),data:{instant:{details:{air_temperature:temp,wind_speed:wind,apparent_air_temperature:feel}},next_1_hours:{summary:{symbol_code:symbol},details:mm===null?{}:{precipitation_amount:mm}}}}
})}}}
const norm=(r,t=T)=>normalize(r,1,2,'mock',t)
module.exports={raw,norm,T,H,a}
if(require.main===module)(async()=>{
for(const [time,stop,limit] of [['05:35','01T21:35','02T05:35'],['14:20','02T06:20','02T14:20']]){
const t=Date.parse('2026-01-01T'+time+':00+09:00'),f=norm(raw(45,undefined,T-4*H),t)
a.equal(f.coverage.recommended.actual.end_utc,iso(Date.parse('2026-01-'+stop+':00+09:00')))
a.equal(f.coverage.normalized.actual.end_utc,iso(Date.parse('2026-01-'+limit+':00+09:00')))
a.equal(f.weatherByHour[0].start_utc,iso(t));a.equal(f.coverage.status,'full');console.log(time,stop,limit)}
for(const n of [36,24,20,16,12,8,6,1]){
let c=norm(raw(n)).coverage;a.equal(c.normalized.hours,Math.min(n,24));a.equal(c.recommended.hours,Math.min(n,16));a.equal(c.status,n>=24?'full':n>=16?'short_normalization':'partial');console.log(n,c.status)}
let r=raw();r.properties.timeseries.splice(4,1)
a.equal(norm(r).coverage.recommended.hours,15);a.equal(norm(r).coverage.recommended.gaps[0].start_utc,iso(T+4*H))
a.throws(()=>norm(raw(0)),{code:'NO_FORECAST'})
for(const i of [0,16]){let f=norm(raw(30,j=>({mm:i===j?2:0})),T+H/2);a.equal(f.rainAmount,null);a.equal(f.rain.periods[0].status,'boundary');a.equal(f.rain.known_amount_mm,0)}
a.equal(norm(raw(30,i=>({mm:i>=15?1:0}))).rainAmount,1)
a.equal(norm(raw(30,i=>({mm:i>=16?1:0}))).rainSoon,false)
a.equal(norm(raw()).rainAmount,0)
a.equal(norm(raw(30,()=>({symbol:'snow',mm:null}))).rain.periods[0].amount_mm,null)
let t=T,calls=0;Date.now=()=>t;global.fetch=async()=>{calls++;return Response.json(raw())}
let f=await fetchForecast(1,2);t+=H;let g=await fetchForecast(1,2);a.equal(calls,1);a.notEqual(f.generation_time,g.generation_time);a.equal(g.first_forecast_time,iso(t));a.equal(g.coverage.recommended.actual.end_utc,iso(t+16*H));console.log('A PASS gaps, empty, rain, cache',calls)
})()
