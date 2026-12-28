const {raw,norm,T,H,a}=require('./a.cjs'),{buildOptions,server}=require('../../../server')
const chrome=require('./chrome.cjs')
const data=f=>({forecast:f,options:buildOptions(f,3,'soft','masculine')})
let gap=raw();gap.properties.timeseries.splice(3,1)
const fixtures={dry:data(norm(raw())),gap:data(norm(gap)),short:data(norm(raw(6))),medium:data(norm(raw(20))),missing:data(norm(raw(8,()=>({symbol:'snow',mm:null})))),edge:data(norm(raw(24,i=>({mm:i===0?1:0})),T+H/2)),fail:{error:'예보 없음'}}
async function test(){
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const check=(name,ok,actual)=>{if(!ok)throw Error(name+JSON.stringify(actual));results.push([name,actual])}
const results=[]
const city=v=>{cityInput.value=v;cityInput.dispatchEvent(new Event('change'))}
const slide=()=>{activityInput.value='4';activityInput.dispatchEvent(new Event('input'))}
const pick=()=>candidateList.querySelector('button').click()
const ready=async()=>{while(loading)await pause(10)}
check('initial',candidateList.children.length===3,candidateList.children.length)
for(const i of [0,1,2,0])candidateList.querySelectorAll('button')[i].click()
check('history order',loadHistory().every((r,i)=>r.option.name===candidates[[0,2,1][i]].name),loadHistory().map(r=>r.option.name))
document.getElementById('refresh').click();await ready()
check('manual',loadHistory().length===3&&candidateList.children.length===3,candidateList.children.length)
check('history',loadHistory().length===3,loadHistory().length)
for(const m of ['missing','edge','dry','medium','gap','short']){
mode=m;await fetchRecommendation('서울',3,'soft','masculine')
const value=[precipEl.textContent,rainList.textContent,notifBody.textContent]
if(m==='missing'||m==='edge')check(m,value.every(v=>v.includes(m==='missing'?'정보 없음':'분리 불가')&&!v.includes('0.0mm')),value)
else if(m==='dry')check(m,value[0]==='0.0mm',value[0])
else check(m,candidateList.children.length===3&&coverageEl.textContent.includes('부족')&&(m==='medium'||coverageEl.textContent.includes('16시간')),coverageEl.textContent)
}
candidateList.querySelectorAll('button')[2].click();check('short pick',loadHistory()[0].option.name===candidates[2].name&&!!weather,loadHistory()[0].option.name)
mode='fail';city('부산');await ready()
check('error',!weather&&!candidates.length&&[tempEl,windEl,skyEl,precipEl,apparentEl].every(x=>x.textContent==='—')&&!rainList.textContent&&!notifBody.textContent.includes('서울')&&loadHistory().length===3,candidateList.textContent)
mode='dry';pick();await ready();check('retry',!!weather,candidateList.children.length)
const n=calls;slide();resetButton.click();await pause(500);check('reset',calls-n===1&&settings.activity==='3'&&!activityDebounceTimer,calls-n)
const count=calls;slide();city('부산');await pause(500);check('change',calls-count===1,calls-count)
slide();await pause(500);pick();check('debounce',!activityDebounceTimer&&loadHistory()[0].activity===4,loadHistory()[0].activity)
mode='slow';city('서울');check('loading',!candidateList.querySelector('button')&&!weather,loading)
mode='short';city('제주');await pause(200);check('latest',aborts>0&&weather.coverage.recommended.hours===6&&weatherTime.textContent.includes('제주'),[aborts,weatherTime.textContent])
mode='hang';city('부산');await ready()
check('timeout',error?.includes('오래')&&!weather&&controllers.size===0,error)
mode='dry';pick();await ready();pick()
return results
}
const localFetch=fetch; global.fetch=(url,...args)=>{if(!url.startsWith("http://127.0.0.1:")) throw Error("external calls disabled"); return localFetch(url,...args)}
server.listen(0,'127.0.0.1',async()=>{
try{await chrome(async({run,send,until})=>{
await send('Page.enable')
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.fixtures=${JSON.stringify(fixtures)};window.mode='dry';window.aborts=window.calls=0;
window.fetch=async (url,{signal})=>{calls++;let m=mode;
if(m==='hang')return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
if(m==='slow'){signal.addEventListener('abort',()=>aborts++);await new Promise(r=>setTimeout(r,100));m='dry'}
return Response.json(fixtures[m],{status:m==='fail'?502:200})}`})
await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port})
await until("document.querySelectorAll('.candidate').length===3")
console.log(JSON.stringify(await run('('+test+')()')))
const before=await run('JSON.stringify(localStorage)')
await send('Page.reload');await new Promise(r=>setTimeout(r,500))
await until("document.querySelectorAll('.candidate').length===3")
a.equal(await run('JSON.stringify(localStorage)'),before);a.equal(await run('settings.city+loadHistory().length'),'부산3');console.log('reload PASS')
})}finally{server.close()}
})
