const fs=require('fs'),{raw,norm,a,T,H}=require('./a.cjs'),{server,fetchForecast,buildOptions}=require('../../../server'),chrome=require('./chrome.cjs')
const real=fetch,clock=Date.now
const seoul=require('./seoul.json')
let busan,live=0
const report={}
global.fetch=async(url,opts)=>{
if(url.startsWith("http://127.0.0.1:"))return real(url,opts)
if(url.includes('lat=37.5665'))return Response.json(seoul)
if(url.includes('lat=35.1796')){
if(fs.existsSync(__dirname+'/busan.json')){busan=require('./busan.json');Date.now=()=>busan.at;return Response.json(busan.raw)}
a.equal(++live,1)
const res=await real(url,opts)
a.equal(res.status,200);busan={at:clock(),raw:await res.clone().json()}
fs.writeFileSync(__dirname+'/busan.json',JSON.stringify(busan))
return res}
if(url.includes('lat=35.8714'))return new Response('',{status:503})
if(url.includes('lat=37.4563'))return Response.json(raw(0))
if(url.includes('lat=35.1595'))return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason)))
return Response.json(raw(6,i=>({temp:i?3:15,wind:9,symbol:'snow',mm:null}),clock()-120000))
}
server.listen(0,'127.0.0.1',async()=>{
try{
const base='http://127.0.0.1:'+server.address().port
a.equal(await (await real(base)).text(),fs.readFileSync(__dirname+'/../../../app/index.html','utf8'))
console.log('root PASS')
const post=async(extra,status)=>{
let res=await real(base+'/api/recommend',{method:'POST',body:JSON.stringify({city:'대전',activity:3,style:'soft',fashion_style:'masculine',...extra})})
a.equal(res.status,status);const d=await res.json();if(status===400)a.ok(d.error);return d}
for(const x of [{activity:0},{activity:6},{activity:3.5},{activity:7.5},{style:'invalid'},{city:'기타'},{fashion_style:'wrong'}])await post(x,400)
for(const activity of [1,5]){const d=await post({activity},200);a.equal(d.options.length,3);a.ok(d.options.every(o=>o.items.includes('우산')));a.equal(d.forecast.coverage.status,'partial')}
await post({city:'대구'},502)
a.match((await post({city:'인천'},502)).error,/다시/)
await a.rejects(fetchForecast(35.1595,126.8526,25),{code:'WEATHER_TIMEOUT'})
console.log('HTTP PASS')
Date.now=()=>Date.parse('2026-12-23T04:28:00Z')
await chrome(async({run,send,until})=>{
await send('Page.enable')
await send('Page.navigate',{url:base})
for(const city of ['서울','부산']){
if(city==='부산'){Date.now=clock;await run("cityInput.value='부산';cityInput.dispatchEvent(new Event('change'))")}
await until("document.querySelectorAll('.candidate').length===3")
const x=await run('({f:weather,items:candidates.map(c=>c.items),screen:[tempEl,apparentEl,windEl,precipEl,skyEl,coverageEl,rainList,notifBody].map(e=>e.textContent),count:candidateList.children.length})')
const r=city==='서울'?seoul:busan.raw
const f=x.f,t=Date.parse(f.generation_time),rows=r.properties.timeseries.filter(e=>Date.parse(e.time)+H>t&&Date.parse(e.time)<t+16*H)
const d=rows[0].data.instant.details,temps=rows.map(e=>e.data.instant.details.air_temperature)
const mm=rows[0].data.next_1_hours.details.precipitation_amount
report[city]={raw:[d.air_temperature,d.apparent_air_temperature??null,d.wind_speed,mm,Math.min(...temps),Math.max(...temps)],server:[f.temperature,f.apparent_temperature,f.windSpeed,f.precipitation,f.summary.low,f.summary.high],...x}
fs.writeFileSync(__dirname+'/comparison.json',JSON.stringify(report,null,2))
a.equal(x.count,3);a.deepEqual(report[city].raw.slice(0,3),report[city].server.slice(0,3));a.deepEqual(report[city].raw.slice(4),report[city].server.slice(4))
a.equal(x.screen[0],d.air_temperature.toFixed(1));a.equal(x.screen[1],d.apparent_air_temperature?.toFixed(1)??'—');a.equal(x.screen[2],d.wind_speed.toFixed(1)+' m/s')
if(mm===0){a.equal(f.precipitation,0);a.equal(x.screen[3],'0.0mm')}
else if(mm>0){a.equal(f.precipitation,null);a.match(x.screen[3],/분리/)}
a.ok(x.screen[5].includes('KST'));a.ok(x.screen[7].includes('최저')||await run("candidateList.textContent.includes('최저 '+weather.summary.low+'°C, 최고 '+weather.summary.high+'°C')"))
const wet=rows.some(e=>e.data.next_1_hours.details.precipitation_amount>0||/rain|snow|sleet/.test(e.data.next_1_hours.summary.symbol_code))
a.equal(f.rainSoon,wet);if(wet)a.ok(x.items.every(items=>items.includes('우산')))
console.log(city,report[city].raw,x.screen.slice(0,6),wet)
}
})
console.log('D PASS live calls',live)
}finally{server.close()}
})
