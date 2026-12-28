const assert=require('node:assert/strict');
const {validate,rpc,receiptId}=require('../integrations/myco/sitewarrior-myco.cjs');
const candidate={external_id:'test:1',name:'Synthetic fixture',source_url:'https://example.com/',website:'https://example.com/',evidence:'Fixture only'};
(async()=>{
assert.deepEqual(validate([candidate]),[candidate]);assert.deepEqual(validate({leads:[candidate]}),[candidate]);
for(const x of [[],[{}],[{...candidate,stage:'Interested'}],[{...candidate,deposit:'500'}],[{...candidate,source_url:'file:///etc/passwd'}],[{...candidate,source_url:'https://user:pass@example.com/'}],[{...candidate,evidence:''}],[{...candidate,channel:'TikTok'}]])assert.throws(()=>validate(x));
assert.throws(()=>receiptId('invalid'));assert.equal(receiptId('00000000-0000-4000-8000-000000000001'),'00000000-0000-4000-8000-000000000001');
const token='swm_'+'a'.repeat(64);let seen=false;
const fake=async(url,options)=>{seen=true;assert.equal(url,'https://ajoqbydgjhenfbttozeq.supabase.co/rest/v1/rpc/sw_myco_ping');assert.equal(options.headers['x-sw-myco-token'],token);assert.ok(options.headers.apikey.startsWith('sb_publishable_'));assert.equal(options.redirect,'error');assert.equal(options.body,'{}');return {ok:true,json:async()=>({ok:true})}};
assert.deepEqual(await rpc('sw_myco_ping',{},token,fake),{ok:true});assert.ok(seen);
await assert.rejects(()=>rpc('sw_snapshot',{},token,fake),/Unsupported/);await assert.rejects(()=>rpc('sw_myco_ping',{},'bad',fake),/token/i);
await assert.rejects(()=>rpc('sw_myco_ping',{},token,async()=>({ok:false,status:403,json:async()=>({code:'42501',message:token})})),e=>!e.message.includes(token));
console.log('Myco validation, least-privilege method allowlist, fixed origin, no redirects and sanitized errors: OK');
})().catch(e=>{console.error(e);process.exitCode=1});
