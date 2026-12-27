const segmentKey='sw4:'+account.login;
let segment=JSON.parse(localStorage.getItem(segmentKey)||'{}');
const fields={region:'Markets',continent:'Continent',state:'State',city:'City',icp:'ICP',language:'Language',currency:'Currency',industry:'Industry',channel:'Channel',provider:'Source',owner:'Owner',offer:'Offer',status:'Verification',stage:'Stage',follow:'Follow-up'};
function market(raw){
 const s=String(raw||'').trim();
 return ({us:'United States',usa:'United States','u.s.':'United States','united states of america':'United States','united states':'United States',uk:'United Kingdom',gb:'United Kingdom','united kingdom':'United Kingdom',pl:'Poland',poland:'Poland'})[s.toLowerCase()]||s||'Unspecified'
}
function segmentValue(l,k){
 if(k==='region')return market(l.region);
 if(k==='follow')return !l.followup?'Unscheduled':l.followup<today()?'Overdue':l.followup===today()?'Today':'Upcoming';
 return l[k]||'Unspecified'
}
function scopeLeads(){return db.leads.filter(l=>Object.keys(fields).every(k=>!segment[k]?.length||segment[k].includes(segmentValue(l,k))))}
function segmentBar(){
 const keys=Object.keys(fields).filter(k=>segment[k]?.length);
 return '<div class="segmentBar">'+button('Markets'+(segment.region?.length?' · '+segment.region.length:''),'markets')+button('Filters'+(keys.length?' · '+keys.length:''),'segments')+button('Saved views','savedViews')+keys.map(k=>'<button data-remove="'+k+'">'+esc(segment[k].join(', '))+' ×</button>').join('')+(keys.length?button('Reset','resetSegments'):'')+'<small>'+scopeLeads().length+' / '+db.leads.length+' leads</small></div>'
}
function applySegment(s){
 segment=s;localStorage.setItem(segmentKey,JSON.stringify(s));selected.clear();leadTab='All';viewFilter='All';filters={query:'',industry:'All',provider:'All',region:'All',channel:'All'};$('#modal').close();closeIns();render()
}
function chooseSegments(marketsOnly){
 const keys=marketsOnly?['region']:Object.keys(fields);
 const html=keys.map(k=>{
 let values=[...new Set([...(segment[k]||[]),...db.leads.map(l=>segmentValue(l,k)),...(k==='region'?['United States','United Kingdom','Poland']:k==='follow'?['Today','Overdue','Upcoming','Unscheduled']:[])])].sort();
 return values.length?'<fieldset><legend>'+fields[k]+'</legend>'+values.map(v=>'<label><input type="checkbox" name="'+k+'" value="'+esc(v)+'" '+(segment[k]?.includes(v)?'checked':'')+'> '+esc(v)+'</label>').join('')+'</fieldset>':''
 }).join('');
 dialog(marketsOnly?'Markets':'Filters','<div class="chooser">'+html+'</div><div class="form-actions">'+button('Clear all','resetSegments')+'<button class="primary" id="applySegment">Apply</button></div>');
 $('#applySegment').onclick=()=>{let next={...segment};for(let k of keys)next[k]=$$('.chooser input[name="'+k+'"]:checked').map(i=>i.value);applySegment(next)}
}
act.markets=()=>chooseSegments(true);act.segments=()=>chooseSegments(false);act.resetSegments=()=>applySegment({});
act.savedViews=()=>{
 const saved=db.segments||[];
 dialog('Saved views','<div class="stack">'+saved.map((v,i)=>'<div class="row">'+button(esc(v.name),'useView','',String(i))+button('Remove','removeView','',String(i))+'</div>').join('')+'<input id="viewName" maxlength="60" placeholder="Name this filter combination">'+button('Save current filters','saveView','primary')+'</div>')
};
act.saveView=()=>{let name=$('#viewName').value.trim();if(!name)return $('#viewName').focus();(db.segments??=[]).push({name,segment:structuredClone(segment)});save();act.savedViews()};
act.useView=i=>applySegment(db.segments[i].segment);
act.removeView=i=>{db.segments.splice(+i,1);save();act.savedViews()};
document.addEventListener('click',e=>{let b=e.target.closest('[data-remove]');if(b)applySegment({...segment,[b.dataset.remove]:[]})});
for(const p of ['Lead Database','Sales Pipeline']){const fn=views[p];views[p]=()=>segmentBar()+fn()}
