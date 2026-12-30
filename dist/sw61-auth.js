
const sections=['leads','offers','messages','icps','inbox','providers','quality','campaigns','prototypes','rules','logs','work']
function canonical(v){
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']'
 if(v && typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'
 return JSON.stringify(v)
}
function records(body){
 const out=new Map()
 if(!body)return out
 for(const section of sections){
  if(section==='work'&&body.work===undefined)continue; if(!Array.isArray(body[section]))throw Error('Invalid section: '+section)
  for(const item of body[section]){
   if(!item||typeof item.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(item.id)||out.has(section+'/'+item.id))throw Error('Invalid or duplicate ID')
   out.set(section+'/'+item.id,item)
  }
 }
 out.set('settings/workspace',Object.fromEntries(Object.entries(body).filter(([k])=>!sections.includes(k))))
 return out
}
function changes(before,after){
 const a=records(before),b=records(after),result=[]
 for(const key of new Set([...a.keys(),...b.keys()])){
  const old=a.get(key)??null,next=b.get(key)??null
  if(canonical(old)===canonical(next))continue
  const [section,id]=key.split('/')
  result.push({section,id,before:old,after:next})
 }
 return result
}


;
let account,version=-1,pending=0,broken=false,chain=Promise.resolve(),baseline=null,syncing=false
const sessionKey='sw5-session:'+SUPABASE_URL
let authSession=null,refreshTask=null,live=null,ref=0,liveReady=false
try{authSession=JSON.parse(sessionStorage.getItem(sessionKey)||'null')}catch{}
function setSession(s){
 authSession=s
 if(s)sessionStorage.setItem(sessionKey,JSON.stringify(s))
 else sessionStorage.removeItem(sessionKey)
}
async function request(path,opts={},token){
 const headers={apikey:SUPABASE_KEY,...opts.headers}
 if(token)headers.Authorization='Bearer '+token
 if(opts.body && typeof opts.body==='string')headers['Content-Type']='application/json'
 const r=await fetch(SUPABASE_URL+path,{...opts,headers,cache:'no-store'})
 if(!r.ok){
  const detail=await r.json().catch(()=>({}))
  throw Error(detail.code==='40001'?'409':detail.code==='42501'?'403':String(r.status))
 }
 return r
}
async function authGrant(grant,body){
 const r=await request('/auth/v1/token?grant_type='+grant,{method:'POST',body:JSON.stringify(body)})
 const s=await r.json()
 setSession({access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at||Math.floor(Date.now()/1000)+s.expires_in})
 return authSession.access_token
}
async function token(){
 if(!authSession)throw Error('401')
 if(authSession.expires_at>Date.now()/1000+60)return authSession.access_token
 if(!refreshTask)refreshTask=authGrant('refresh_token',{refresh_token:authSession.refresh_token}).then(t=>{
  if(live?.readyState===1)sendLive('realtime:sw_audit','access_token',{access_token:t})
  return t
 }).catch(e=>{if(['400','401','403'].includes(e.message)){setSession(null);throw Error('401')}throw e}).finally(()=>refreshTask=null)
 return refreshTask
}
async function rpc(name,body={}){
 const r=await request('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(body)},await token())
 return r.json()
}
async function api(path,data){
 if(path==='login')return authGrant('password',{email:data.login,password:data.password})
 if(path==='logout'){
  try{await request('/auth/v1/logout?scope=local',{method:'POST'},await token())}finally{setSession(null);live?.close()}
  return
 }
 if(path==='audit'){
  const r=await request('/rest/v1/sw_audit?select=rev,actor_name,stamp,changes&order=rev.desc&limit=200',{},await token())
  return (await r.json()).map(a=>[a.rev,a.actor_name,Date.parse(a.stamp)/1000,JSON.stringify(a.changes)])
 }
 if(path==='state'&&data){
  const delta=changes(baseline,data.body)
  return rpc('sw_apply',{p_changes:delta})
 }
 return rpc('sw_snapshot')
}
function lock(e){
 broken=true
 document.querySelector('#modal')?.close()
 const box=document.querySelector('#gate');box.hidden=false
 box.innerHTML='<section><h2>Changes not saved</h2><p></p><button id="recover">Download pending copy</button> <button id="reload">Reload server version</button></section>'
 box.querySelector('p').textContent=({'403':'Insufficient permissions','409':'This record changed in another session. Download your pending copy and reconcile it.','401':'Session expired'})[e.message]||'Storage unavailable or invalid data'
 box.querySelector('#recover').onclick=()=>download('pending.json',JSON.stringify(db))
 box.querySelector('#reload').onclick=()=>location.reload()
}
function commit(){
 if(['viewer','scout'].includes(account.role)){db=structuredClone(baseline||blank());toast('Read only');render();return}
 if(broken)return
 let delta
 const body=structuredClone(db)
 try{delta=changes(baseline,body)}catch(e){lock(e);return}
 if(!delta.length)return
 if(delta.some(d=>d.section==='work')&&!Array.isArray(account.body?.work)){db=structuredClone(baseline||blank());render();toast('Projects and finance require database migration 005');return}
 baseline=body
 pending++;$('#saveLabel').textContent='Saving…'
 chain=chain.then(async()=>{
  if(broken)return
  await rpc('sw_apply',{p_changes:delta})
  if(!--pending){$('#saveLabel').textContent='Saved · '+account.login;setTimeout(sync,0)}
 }).catch(lock)
}
async function sync(){
 if(syncing||broken||pending||document.hidden||$('#modal').open||document.querySelector(':focus:is(input,textarea,select)'))return
 syncing=true
 const start=baseline
 try{
  const m=await rpc('sw_revision')
  if(m.rev===version&&m.role===account.role&&m.login===account.login&&canonical(m.team)===canonical(account.team)){ $('#saveLabel').textContent=(liveReady?'Live · ':'Synced · ')+account.login;return }
  const next=await api('state')
  if(start!==baseline||pending||broken||$('#modal').open||document.querySelector(':focus:is(input,textarea,select)'))return
  const changed=next.rev!==version||next.role!==account.role||next.login!==account.login||canonical(next.team)!==canonical(account.team)
  version=next.rev;account=next
  if(changed||canonical(next.body)!==canonical(baseline)){
   baseline=structuredClone(next.body);db=structuredClone(next.body||blank());render()
  }
  $('#saveLabel').textContent=(liveReady?'Live · ':'Synced · ')+account.login
 }catch(e){if(['401','403'].includes(e.message)){setSession(null);location.reload()}else $('#saveLabel').textContent='Offline · retrying'}
 finally{syncing=false}
}
function sendLive(topic,event,payload){
 live?.send(JSON.stringify([topic==='phoenix'?null:'1',String(++ref),topic,event,payload]))
}
async function connectLive(){
 if(!authSession || live?.readyState===0||live?.readyState===1)return
 try{
 const t=await token()
 const u=SUPABASE_URL.replace(/^https:/,'wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(SUPABASE_KEY)+'&vsn=2.0.0'
 live=new WebSocket(u)
 live.onopen=()=>sendLive('realtime:sw_audit','phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[{event:'INSERT',schema:'public',table:'sw_audit'}],private:false},access_token:t})
 live.onmessage=e=>{
  try{const [join,r,topic,event,payload]=JSON.parse(e.data)
   if(event==='postgres_changes')sync()
   if(event==='phx_reply'&&topic==='realtime:sw_audit'&&payload.status==='ok')liveReady=true
   if(event==='phx_error'||event==='phx_close'){liveReady=false;live.close()}
  }catch{}
 }
 live.onclose=()=>{liveReady=false}
 }catch{liveReady=false}
}
async function boot(){
 try{
  account=await api('state')
  if(!account.body&&account.role!=='admin')throw Error('Initialize')
 }catch(e){
  const form=document.querySelector('#login')
  if(authSession)form.querySelector('p').textContent=e.message==='Initialize'?'Ask an admin to initialize the workspace.':e.message==='403'?'Your account needs a SiteWarrior role.':e.message==='404'?'Database setup required.':e.message==='401'?'Session expired. Sign in again.':'Cannot connect. Check project setup and retry.'
  form.onsubmit=async ev=>{
   ev.preventDefault();const btn=form.querySelector('button');btn.disabled=true
   try{await api('login',Object.fromEntries(new FormData(form)));location.reload()}catch(err){form.querySelector('p').textContent=err.message==='429'?'Wait a minute and retry':'Sign-in failed. Check credentials and server.';btn.disabled=false}
  }
  return
 }
 version=account.rev;baseline=structuredClone(account.body)
 for(const file of ['sw61'])await new Promise((ok,no)=>{const s=document.createElement('script');s.src=file+'.js';s.onload=ok;s.onerror=no;document.body.append(s)})
 $('#gate').hidden=true
 if(!account.body)commit()
 else $('#saveLabel').textContent=account.login+' · '+account.role
 $('#exit').onclick=async()=>{await chain;if(broken)return;try{await api('logout',{})}finally{location.reload()}}
 setInterval(sync,8000)
 setInterval(()=>{if(live?.readyState===1){sendLive('phoenix','heartbeat',{});token().catch(()=>{})}else connectLive()},20000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();connectLive()}})
 connectLive()
}
boot().catch(()=>{document.querySelector('#login p').textContent='App initialization failed. Reload and retry.'})
window.addEventListener('beforeunload',event=>{
 if(pending&&!broken){event.preventDefault();event.returnValue=true}
})
