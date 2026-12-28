const vm=require('vm'),fs=require('fs'),assert=require('assert')
const el={dataset:{},style:{removeProperty(){},setProperty(){}},classList:{toggle(){},remove(){},add(){}},querySelector(){return null},insertAdjacentHTML(){},addEventListener(){},setAttribute(){},close(){}}
const env=vm.createContext({account:{body:null,team:['Adi'],login:'Adi',role:'admin'},document:{body:el,documentElement:el,querySelector(s){return ['#salesCanvas','#earth','#field'].includes(s)?null:el},querySelectorAll(){return []},addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},matchMedia:()=>({matches:true}),structuredClone,setInterval(){},setTimeout(){},clearTimeout(){},assert,URL,console,commit(){},requestAnimationFrame(){},addEventListener(){}})
env.window=env
for(const file of ['app','segments','warframe','operations','myco'])vm.runInContext(fs.readFileSync('dist/'+file+'.js','utf8'),env,{filename:file})
vm.runInContext('db.leads.push({...leadBase(),name:"Check",region:"US"});for(const [k,f] of Object.entries(views)){console.log(k);f()}',env)
vm.runInContext(`
assert.equal(market("USA"),"United States")
assert.equal(convertRows([{name:"Other",phone:"+1 212 555 0100"},{name:"Third",phone:"12125550100"}]).duplicates,1)
assert.ok(fieldLead(db.leads[0]).includes("Owner"))
assert.equal(rank({...db.leads[0],status:"Verified",finding:"missing",evidence:"check",stage:"Interested",email:"a@example.com",followup:today()})[0],100)
picked.add(db.leads[0].id);shift("Interested")
assert.equal(db.leads[0].stage,"Interested")
console.log("OK")
`,env)
