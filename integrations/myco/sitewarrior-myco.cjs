#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
// Public app key only. Keep the write token in Myco Secrets, never in the prompt/repo.
const endpoint='https://ajoqbydgjhenfbttozeq.supabase.co/rest/v1/rpc/';
const publishable='sb_publishable_b5gHYIRMsoDLbAMRSHU5bA_Dm8vBKUJ';
const fields=new Set(['external_id','name','industry','region','city','icp','website','email','phone','instagram','contact','channel','finding','evidence','source_url','notes']);
const url=/^https?:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}(:[0-9]{1,5})?([/?#][^\s]*)?$/i;
function validate(batch){
 if(!Array.isArray(batch)&&batch&&typeof batch==='object')batch=batch.leads;
 if(!Array.isArray(batch)||batch.length<1||batch.length>100)throw Error('Provide 1–100 leads in a JSON array or {"leads":[...]}');
 for(const row of batch){
  if(!row||Array.isArray(row)||typeof row!=='object')throw Error('Invalid lead object');
  for(const [k,v] of Object.entries(row))if(!fields.has(k)||typeof v!=='string'||v.length>4000)throw Error('Unsupported or oversized field: '+k);
  if(!/^[A-Za-z0-9_.:-]{1,120}$/.test(row.external_id||'')||!row.name?.trim()||row.name.trim().length>200||!row.evidence?.trim()||!url.test(row.source_url||'')||(row.website&&!url.test(row.website)))throw Error('Each lead needs external_id, name, evidence and public source_url; website must be a URL if present');
  if(!['','Email','Instagram','WhatsApp','Phone'].includes(row.channel||''))throw Error('Unsupported channel');
 }
 if(Buffer.byteLength(JSON.stringify(batch))>340000)throw Error('Batch exceeds size limit; split it');
 return batch;
}
function receiptId(id){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))throw Error('Provide a receipt UUID');return id}
async function rpc(method,body,token,fetcher=globalThis.fetch){
 if(!/^swm_[a-f0-9]{64}$/.test(token||''))throw Error('Missing/invalid SW_MYCO_TOKEN. Configure it using Myco Secrets.');
 if(!['sw_myco_ping','sw_myco_submit','sw_myco_receipt'].includes(method))throw Error('Unsupported operation');
 let response;
 try{response=await fetcher(endpoint+method,{method:'POST',headers:{apikey:publishable,'content-type':'application/json','x-sw-myco-token':token},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})}catch{throw Error('Network request failed or timed out; retry with the same external_id values')}
 if(!response.ok){const detail=await response.json().catch(()=>({}));const codes={'42501':'Integration key missing, expired, revoked or receipt not owned','22023':'Invalid batch or intake quota reached','23505':'External ID already used with different content','PGRST202':'Myco migration not deployed or schema not yet reloaded'};throw Error(codes[detail.code]||'CRM API returned HTTP '+response.status)}
 return response.json();
}
async function main(args=process.argv.slice(2)){
 const [cmd,arg]=args;if(args.length>2||!['ping','submit','receipt'].includes(cmd)||(cmd==='ping'&&arg))throw Error('Usage: sitewarrior-myco ping | submit [file.json|-] | receipt UUID');
 const token=process.env.SW_MYCO_TOKEN;
 let result;
 if(cmd==='ping')result=await rpc('sw_myco_ping',{},token);
 else if(cmd==='receipt')result=await rpc('sw_myco_receipt',{p_id:receiptId(arg)},token);
 else {const input=fs.readFileSync(!arg||arg==='-'?0:arg);if(input.length>350000)throw Error('Input too large');result=await rpc('sw_myco_submit',{p_batch:validate(JSON.parse(input.toString('utf8')))},token);}
 process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
if(require.main===module)main().catch(e=>{console.error('SiteWarrior: '+e.message);process.exitCode=1});
module.exports={validate,receiptId,rpc};
