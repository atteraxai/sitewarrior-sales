const sections=['leads','offers','messages','icps','inbox','providers','quality','campaigns','prototypes','rules','logs']
function canonical(v){
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']'
 if(v && typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'
 return JSON.stringify(v)
}
function records(body){
 const out=new Map()
 if(!body)return out
 for(const section of sections){
  if(!Array.isArray(body[section]))throw Error('Invalid section: '+section)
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
