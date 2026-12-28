const chrome=require('./chrome.cjs'),fs=require('fs'),a=require('node:assert/strict')
const url=require('url').pathToFileURL(__dirname+'/../../../topic_final.html').href
function layout(){
const all=s=>[...document.querySelectorAll(s)]
const bad=[]
for(const e of all('p,h1,h2,h3,th,td,.card,.flow-step,.table-wrap,.scale,.availability,figure')){
if(e.clientWidth&& (e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1))bad.push(e.outerHTML.slice(0,80))
}
for(const svg of all('svg[viewBox]').filter(e=>e.getBoundingClientRect().width)){
const box=svg.viewBox.baseVal,seen=[]
for(const t of svg.querySelectorAll('text')){
const b=t.getBBox()
if(b.x<0||b.y<0||b.x+b.width>box.width||b.y+b.height>box.height)bad.push('clip '+t.textContent)
if(seen.some(c=>b.x<c.x+c.width&&c.x<b.x+b.width&&b.y<c.y+c.height&&c.y<b.y+b.height))bad.push('overlap '+t.textContent)
seen.push(b)
}}
return {width:innerWidth,scroll:document.documentElement.scrollWidth,rows:all('tbody tr').length,bad}
}
chrome(async({send,run,until,wait})=>{
await send('Page.navigate',{url})
await until('!!document.querySelector("tbody")')
await run('document.fonts.ready.then(()=>true)')
await run('document.querySelector("details").open=true')
let failures=0
for(const width of [1440,1120,1024,768,390,360,320]){
await send('Emulation.setDeviceMetricsOverride',{width,height:900,mobile:width<720,deviceScaleFactor:1})
await wait(250)
let r=await run('('+layout+')()')
console.log(JSON.stringify(r))
if(r.bad.length||r.rows!==28||r.scroll>width||r.width!==width)failures++
if([1440,390].includes(width)){
const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
fs.writeFileSync(__dirname+'/'+width+'.png',Buffer.from(data,'base64'))
}
}
a.equal(failures,0)
})
