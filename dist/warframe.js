"use strict";
/* Spatial layer. Uses the existing CRM model and actions; no new data store. */
(()=>{
const originalNav=nav, originalRender=render, originalGo=go, originalInspect=renderInspector, originalClose=closeIns;
let focusStage=stages.find(s=>db.leads.some(l=>l.stage===s&&qualifiedRecord(l)))||'New';
function qualifiedRecord(l){return !['Suppressed','Rejected'].includes(l.status)}
let view3d,dragPos=null,moving=null,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
function deckDashboard(){
 const won=scopeLeads().filter(l=>l.stage==='Closed won').length,dueNow=scopeLeads().filter(due).sort((a,b)=>a.followup.localeCompare(b.followup));
 const pool=scopeLeads().filter(qualifiedRecord);if(!pool.some(l=>l.stage===focusStage)&&pool.length)focusStage=pool[0].stage;
 const open=pool.filter(l=>active(l)&&l.status==='Verified'&&l.stage!=='New');
 return `<div class="studio"><div class="row between"><h1>Sales flow</h1><div class="row">${button(ico('upload')+' Import','import')}${button(ico('plus')+' New lead','newLead','primary')}</div></div>
 ${segmentBar()}<div class="numbers"><button data-go="Lead Database">Leads<b>${scopeLeads().length}</b></button><button data-go="Sales Pipeline">Open pipeline<b>${esc(sum(open))}</b></button><button data-go="Analytics">Collected<b>${esc(sum(pool,'deposit'))}</b></button><button data-act="goal">Sales goal<b>${won} / ${db.goal}</b></button>
 <div class="row">${button(paused?'Play motion':'Pause motion','motion')}${button(ico('pipeline')+' Board','openStageBoard')}</div></div>
 <div class="river"><div class="track"><canvas id="salesCanvas" aria-hidden="true"></canvas>${stages.map((s,i)=>`<button data-scene-stage="${s}" aria-pressed="${focusStage===s}" title="Select ${s} or drop a lead here"><span>${s}</span><b>${pool.filter(l=>l.stage===s).length}</b><i></i></button>`).join('')}</div></div>
 <div class="ledger"><section id="companies">${records()}</section><section><div class="row between"><h2>Follow-ups due · ${dueNow.length}</h2>${goBtn('All actions','Action Center')}</div>${dueNow.map(l=>button(esc(l.name)+'<small>'+fmtDate(l.followup)+'</small>','inspect','dueRow',l.id)).join('')||'<p>No follow-ups due.</p>'}</section></div></div>`
}
function records(){
 let list=scopeLeads().filter(l=>qualifiedRecord(l)&&l.stage===focusStage);
 return `<div class="row between"><h2>${focusStage} · ${esc(sum(list))}</h2>${button(ico('plus')+' Add here','stageNewLead')}</div>${list.length?list.map(l=>`<div draggable="true" class="record" data-record="${l.id}"><span title="Drag to a stage">⠿</span><button data-act="inspect" data-id="${l.id}">${company(l)}</button><small>${esc(l.channel)}</small><b>${money(l.value,l.currency)}</b><select aria-label="Stage for ${esc(l.name)}">${opts(stages,l.stage)}</select></div>`).join(''):'<p>No leads here yet. Add a company or import a list.</p>'}`
}
function updateScene(s){
 if(!stages.includes(s))return;
 focusStage=s;
 $$('.track button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sceneStage===s)));
 $('#companies').innerHTML=records();view3d?.paint()
}
function moveLead(id,s){
 const l=db.leads.find(l=>l.id===id);
 if(!l||!stages.includes(s)||l.stage===s)return;
 l.stage=s;focusStage=s;log(l.name+' · '+s,l);save(false);render();
 $('.track [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
document.addEventListener('change',e=>{let r=e.target.closest('.record');if(r)moveLead(r.dataset.record,e.target.value)});
document.addEventListener('dragstart',e=>{moving=e.target.closest('.record')?.dataset.record;if(moving)e.dataTransfer.setData('text/plain',moving)});
document.addEventListener('dragover',e=>{let b=e.target.closest('[data-scene-stage]');if(b&&moving){e.preventDefault();b.classList.add('landing')}});
document.addEventListener('dragleave',e=>e.target.closest('[data-scene-stage]')?.classList.remove('landing'));
document.addEventListener('drop',e=>{let b=e.target.closest('[data-scene-stage]');if(b&&moving){e.preventDefault();moveLead(moving,b.dataset.sceneStage)}});
document.addEventListener('dragend',()=>{moving=null;$$('.landing').forEach(b=>b.classList.remove('landing'))});
act.motion=(_,b)=>{paused=!paused;b.textContent=paused?'Play motion':'Pause motion';view3d?.paint()};
function scene(canvas){
 const ctx=canvas.getContext('2d'),track=canvas.parentElement;
 const total=stages.length,counts=stages.map(s=>scopeLeads().filter(l=>qualifiedRecord(l)&&l.stage===s).length);
 let frame=0,t=0,last=0,hover=-1,position=stages.indexOf(focusStage),dead=false;
 const buttons=[...track.querySelectorAll('button')];
 buttons.forEach((b,i)=>{b.onpointerenter=()=>{hover=i;paint()};b.onpointerleave=()=>{hover=-1;paint()}});
 function draw(now){
 frame=0;if(dead)return;
 if(!paused&&now-last<33){paint();return}
 last=now;if(!paused)t+=.018;
 const w=track.clientWidth,h=track.clientHeight,d=Math.min(devicePixelRatio,1.6);
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
 const target=hover<0?stages.indexOf(focusStage):hover;
 position+= (target-position)*(paused?1:.14);
 const light=document.documentElement.dataset.theme==='light';
 const accent=light?'173,28,40':'255,82,73',base=light?'38,46,57':'222,231,245';
 const grad=ctx.createLinearGradient(0,0,w,0);
 for(let i=0;i<=60;i++){
 const a=Math.exp(-Math.pow((i/60*total-position-.5)*1.25,2));
 const c=base.split(',').map((x,k)=>Math.round(+x*(1-a)+accent.split(',')[k]*a));
 grad.addColorStop(i/60,'rgb('+c.join(',')+')')
 }
 ctx.strokeStyle=grad;
 const max=Math.max(1,...counts);
 for(let j=0;j<68;j++){
 const u=j/67,phi=u*6.283;
 ctx.beginPath();
 for(let x=0;x<=w+5;x+=5){
 const v=x/w,k=v*total-.5,i=Math.floor(k),f=(1-Math.cos((k-i)*Math.PI))/2;
 const n=counts[Math.max(0,i)]*(1-f)+counts[Math.min(total-1,i+1)]*f;
 const a=phi+v*9+t*.62;
 const amp=(.095+.085*Math.sqrt(n/max)+.045*Math.exp(-((k-position)**2)))*h;
 const y=h*.62+Math.sin(v*10-t*.5)*h*.065+amp*(Math.sin(a)*.79+Math.cos(phi*2-v*6+t)*.36);
 if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y)
 }
 ctx.globalAlpha=.16+.32*(.5+.5*Math.cos(phi+t));ctx.lineWidth=.85;ctx.stroke()
 }
 ctx.globalAlpha=1;if(!paused)paint()
 }
 function paint(){if(!frame&&!dead)frame=requestAnimationFrame(draw)}
 const observer=new ResizeObserver(paint);observer.observe(track);paint();
 return{paint,dispose(){dead=true;cancelAnimationFrame(frame);observer.disconnect()}}
}
function closeNavigation(){document.body.classList.remove('nav-open');$('#navLaunch')?.setAttribute('aria-expanded','false')}
function toggleNavigation(){let on=document.body.classList.toggle('nav-open');$('#navLaunch').setAttribute('aria-expanded',String(on))}
nav=function(){originalNav();let dock=$('#dock');dock.querySelector('[data-go="AI Agents"]')?.remove();dock.insertAdjacentHTML('beforeend','<span class="dock-divider"></span><button data-act="allModules" title="All modules">'+ico('overview')+'<span>Modules</span></button>');document.body.classList.toggle('overview-page',page==='Stage trend')};
render=function(){view3d?.dispose();view3d=null;originalRender();if(page==='Stage trend'){let canvas=$('#salesCanvas');if(canvas)view3d=scene(canvas)}};
go=function(p){closeNavigation();dragPos=null;originalGo(p)};
renderInspector=function(){originalInspect();if(!insId)return;let i=$('#inspector');if(!dragPos){i.style.removeProperty('left');i.style.removeProperty('top');i.style.removeProperty('right');i.style.removeProperty('bottom');i.style.removeProperty('height')}else if(innerWidth>680){i.style.left=Math.max(4,Math.min(innerWidth-i.offsetWidth-5,dragPos.left))+'px';i.style.top=Math.max(68,Math.min(innerHeight-i.offsetHeight-76,dragPos.top))+'px';i.style.right='auto';i.style.bottom='auto'}
let head=i.querySelector('.inspect-head');if(head){head.addEventListener('pointerdown',e=>{if(innerWidth<=680||e.target.closest('button'))return;let b=i.getBoundingClientRect(),dx=e.clientX-b.left,dy=e.clientY-b.top;head.setPointerCapture?.(e.pointerId);
const move=ev=>{let maxX=Math.max(4,innerWidth-b.width-4),maxY=Math.max(68,innerHeight-b.height-76);dragPos={left:Math.max(4,Math.min(maxX,ev.clientX-dx)),top:Math.max(68,Math.min(maxY,ev.clientY-dy))};i.style.left=dragPos.left+'px';i.style.top=dragPos.top+'px';i.style.right='auto';i.style.bottom='auto';i.style.height=b.height+'px'};
const up=()=>{head.removeEventListener('pointermove',move);head.removeEventListener('pointerup',up);head.removeEventListener('pointercancel',up)};head.addEventListener('pointermove',move);head.addEventListener('pointerup',up);head.addEventListener('pointercancel',up)})}};
closeIns=function(){dragPos=null;let i=$('#inspector');for(let k of ['left','right','top','bottom','height'])i.style.removeProperty(k);originalClose()};
act.closeIns=closeIns;act.expandIns=()=>{dragPos=null;$('#inspector').style.removeProperty('height');wide=!wide;renderInspector()};
act.allModules=toggleNavigation;
act.stageNewLead=()=>leadEdit(null,focusStage);
act.openStageBoard=()=>{let stage=focusStage;go('Sales Pipeline');requestAnimationFrame(()=>{let col=$$('.column').find(c=>c.dataset.stage===stage);if(col){col.scrollIntoView({block:'nearest',inline:'center',behavior:paused?'auto':'smooth'});col.classList.add('stage-highlight');setTimeout(()=>col.classList.remove('stage-highlight'),1200)}})};
const themeOriginal=setTheme;setTheme=function(){themeOriginal();view3d?.paint()};act.theme=setTheme;$('#themeBtn').onclick=setTheme;
$('#navLaunch').onclick=toggleNavigation;$('#collapse').onclick=closeNavigation;$('#mobileNav').onclick=toggleNavigation;
document.addEventListener('click',e=>{let b=e.target.closest('[data-scene-stage]');if(b)updateScene(b.dataset.sceneStage);if(document.body.classList.contains('nav-open')&&!e.target.closest('#sidebar,#navLaunch,[data-act="allModules"]'))closeNavigation()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNavigation();if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){let order=['Overview','Action Center','Lead Database','Sales Pipeline','Unified Inbox','Campaigns'];let n=Number(e.key);if(n>=1&&n<=order.length){e.preventDefault();go(order[n-1])}}});
views.Overview=deckDashboard;
render();
})();
