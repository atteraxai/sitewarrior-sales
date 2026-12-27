const storageInspector=renderInspector
renderInspector=function(){
 storageInspector()
 const l=db.leads.find(l=>l.id===insId)
 if(!l||insTab!=='Screenshots')return
 $('.inspect-body').innerHTML='<section class="cardbody stack"><h3>Private evidence</h3>'+((l.attachments||[]).map((a,i)=>'<div class="row between"><span>'+esc(a.name)+'</span>'+button('Download','getEvidence','',String(i))+'</div>').join('')||'<p>No files attached.</p>')+
 (['admin','sales'].includes(account.role)?button('Attach file','addEvidence','primary'):'')+'</section>'
}
act.addEvidence=()=>{
 const id=insId, input=document.createElement('input')
 input.type='file';input.accept='image/png,image/jpeg,image/webp,application/pdf'
 input.onchange=async()=>{
  const f=input.files[0];if(!f)return
  if(f.size>10485760||!['image/png','image/jpeg','image/webp','application/pdf'].includes(f.type))return toast('Max 10 MB. PNG, JPEG, WebP or PDF.')
  const path=account.user_id+'/'+id+'/'+uid()
  try{
   await request('/storage/v1/object/sw-evidence/'+path,{method:'POST',headers:{'Content-Type':f.type},body:f},await token())
   const l=db.leads.find(l=>l.id===id);if(!l)return
   l.attachments??=[];l.attachments.push({name:f.name,path,type:f.type,size:f.size})
   log('Attached evidence',l);save();render()
  }catch{toast('Upload failed')}
 }
 input.click()
}
act.getEvidence=async i=>{
 const a=db.leads.find(l=>l.id===insId)?.attachments?.[Number(i)]
 if(!a||!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/.test(a.path))return
 try{
  const r=await request('/storage/v1/object/authenticated/sw-evidence/'+a.path,{},await token())
  const url=URL.createObjectURL(await r.blob()),link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }catch{toast('Download failed')}
}
