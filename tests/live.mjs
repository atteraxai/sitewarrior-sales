// Run only after migration, with confirmed test users. Writes two marked records,
// verifies permissions and removes the records in finally (audit history remains).
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
assert.equal(process.env.SW_RUN_LIVE,'yes','Explicit opt-in required')
const config=readFileSync('dist/config.js','utf8')
const url=config.match(/SUPABASE_URL = '([^']+)'/)[1],key=config.match(/SUPABASE_KEY = '([^']+)'/)[1]
async function request(path,body,token){
 const headers={apikey:key,'Content-Type':'application/json'}
 if(token)headers.Authorization='Bearer '+token
 const r=await fetch(url+path,{method:'POST',headers,body:JSON.stringify(body)})
 return {status:r.status,data:await r.json().catch(()=>null)}
}
async function auth(role){
 const email=process.env['SW_'+role+'_EMAIL'],password=process.env['SW_'+role+'_PASSWORD']
 assert(email&&password,'Missing test account credentials: '+role)
 const r=await request('/auth/v1/token?grant_type=password',{email,password})
 assert.equal(r.status,200,'Auth failed for '+role)
 return r.data.access_token
}
const rpc=(name,body,token)=>request('/rest/v1/rpc/'+name,body,token)
const snap=async t=>{
 const r=await rpc('sw_snapshot',{},t);assert.equal(r.status,200);return r.data
}
const apply=(t,...changes)=>rpc('sw_apply',{p_changes:changes},t)
const delta=(before,after)=>({section:'leads',id:(before||after).id,before,after})
const admin=await auth('ADMIN'),sales=await auth('SALES'),viewer=await auth('VIEWER')
const base=await snap(admin);assert(base.body,'Initialize as admin first')
assert.equal(base.role,'admin');assert.equal((await snap(sales)).role,'sales');assert.equal((await snap(viewer)).role,'viewer')
assert((await rpc('sw_snapshot',{},null)).status>=400,'Anonymous access must be denied')
const a={id:randomUUID(),name:'[integration test A]',industry:'',region:'',city:'',state:'',continent:'',zone:'',language:'',icp:'',reason:'',template:'',provider:'Manual',stage:'New',status:'Review',channel:'Instagram',contact:'',website:'',email:'',phone:'',instagram:'',owner:'Unassigned',offer:'No offer',currency:'USD',value:0,deposit:0,followup:'',finding:'',evidence:'',notes:'',created:new Date().toISOString().slice(0,10),updated:new Date().toISOString().slice(0,10),activity:[]}
const b={...a,id:randomUUID(),name:'[integration test B]'}
try{
 assert.equal((await apply(admin,delta(null,a),delta(null,b))).status,200)
 const aa={...a,stage:'Contacted'},bb={...b,stage:'Interested'}
 const results=await Promise.all([apply(admin,delta(a,aa)),apply(sales,delta(b,bb))])
 assert(results.every(x=>x.status===200),'Independent record writes should both pass')
 assert((await apply(sales,delta(a,{...a,stage:'Replied'}))).status>=400,'Stale write must fail')
 assert((await apply(viewer,delta(aa,a))).status>=400,'Viewer write must fail')
 assert((await apply(sales,delta(bb,null))).status>=400,'Sales delete must fail')
 const s=await snap(admin)
 assert.equal(s.body.leads.find(l=>l.id===a.id).stage,'Contacted')
 assert.equal(s.body.leads.find(l=>l.id===b.id).stage,'Interested')
 console.log('Live auth, RLS and record concurrency OK')
}finally{
 const s=await snap(admin)
 for(const l of s.body.leads.filter(l=>[a.id,b.id].includes(l.id)))assert.equal((await apply(admin,delta(l,null))).status,200)
}
