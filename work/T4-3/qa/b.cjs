const {raw,norm,a}=require('./a.cjs'),{buildOptions,server}=require('../../../server')
const options=f=>buildOptions(f,3,'soft','masculine')
for(const [low,high,wind,outer] of [[15,26,3,'가벼운 겉옷'],[8,20,3,'블루종'],[3,15,3,'코트'],[-10,26,3,'코트'],[20,26,3,''],[3,8,9,'방풍 기능이 있는 코트'],[15,26,9,'바람막이'],[16.1,26,3,''],[16,26,3,'가벼운 겉옷'],[15,30,3,'가벼운 겉옷'],[1,5,8,'방풍 기능이 있는 코트'],[12,12,3,'블루종'],[5,5,3,'코트'],[26,26,3,'']]){
for(const symbol of ['clear','rain','snow']){
const f=norm(raw(8,i=>({temp:i?low:high,wind,symbol,mm:symbol==='clear'?0:null})))
const o=options(f);a.equal(o.length,3)
for(const {items,reasons} of o){
a.equal(items.includes('우산'),symbol!=='clear')
a.equal(items.includes('목도리')&&items.includes('모자'),low<=1)
a.equal(items.filter(x=>/코트|블루종|바람막이|겉옷/.test(x)).length,outer?1:0)
if(outer)a.ok(items.join().includes(outer))
a.equal(reasons.join().includes('벗으세요'),high-low>=10)
}
console.log(low,high,wind,symbol,o[0].items.join('/'))
}}
a.deepEqual(options(norm(raw())),options(norm(raw(36,i=>({temp:i>=16?-10:26})))))
for(const n of [36,24,20,16,12,8,6,1]) a.equal(options(norm(raw(n))).length,3)
Date.now=()=>require("./a.cjs").T
global.fetch=async()=>Response.json(raw())
const post=body=>new Promise(resolve=>server.emit('request',Object.assign(require('stream').Readable.from([JSON.stringify(body)]),{headers:{host:'localhost'},method:'POST',url:'/api/recommend'}),{writeHead(status){this.status=status},end(s){resolve({status:this.status,...JSON.parse(s)})}}))
;(async()=>{
for(const extra of [1,5,0,6,3.5,7.5,'3',undefined,{style:'bad'},{city:'bad'},{fashion_style:'wrong'}]){
const r=await post({city:'서울',style:'soft',fashion_style:'unisex',activity:3,...(typeof extra==='object'?extra:{activity:extra})})
a.equal(r.status,[1,5].includes(extra)?200:400);console.log(extra,r.status,r.error||r.options.length)}
console.log('B PASS')
})()
