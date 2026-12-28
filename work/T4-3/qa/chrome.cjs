const fs=require('fs'), {spawn}=require('child_process'), os=require('os')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
module.exports=async fn=>{
const profile=fs.mkdtempSync(os.tmpdir()+'/nalssi-')
const proc=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
let socket
try{
for(let i=0;i<100&&!fs.existsSync(profile+'/DevToolsActivePort');i++)await wait(100)
const port=fs.readFileSync(profile+'/DevToolsActivePort','utf8').split('\n')[0]
const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl)
await new Promise(r=>socket.onopen=r)
let id=0;const pending=new Map()
socket.onmessage=e=>{let msg=JSON.parse(e.data);pending.get(msg.id)?.(msg);pending.delete(msg.id)}
const send=(method,params={})=>new Promise((resolve,reject)=>{
pending.set(++id,m=>m.error?reject(Error(m.error.message)):resolve(m.result))
socket.send(JSON.stringify({method,params,id}))
})
const run=async expression=>{
const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text)
return r.result.value}
const until=async expr=>{for(let i=0;i<150;i++){if(await run(expr))return;await wait(100)}throw Error(expr)}
await fn({run,send,until,wait})
}finally{socket?.close();proc.kill()}
}
