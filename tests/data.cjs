const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict')
const ctx=vm.createContext({assert,structuredClone,console})
vm.runInContext(fs.readFileSync('dist/data.js','utf8'),ctx)
vm.runInContext(`
const empty=Object.fromEntries(sections.map(s=>[s,[]]))
const a={...empty,goal:5,daily:50,team:'SiteWarrior',leads:[{id:'one',name:'A',stage:'New'},{id:'two',name:'B',stage:'New'}]}
const b=structuredClone(a);b.leads[0].stage='Contacted'
const c=structuredClone(a);c.leads[1].stage='Interested'
assert.equal(changes(a,b).length,1)
assert.equal(changes(a,b)[0].id,'one')
assert.equal(changes(a,c)[0].id,'two')
assert.equal(changes(a,{...a,leads:[...a.leads].reverse()}).length,0)
assert.equal(changes(a,{...a,leads:[{stage:'New',name:'A',id:'one'},a.leads[1]]}).length,0)
assert.equal(changes(null,a).length,3)
assert.equal(changes(a,{...a,leads:[a.leads[0]]})[0].after,null)
assert.throws(()=>changes(a,{...a,leads:[a.leads[0],a.leads[0]]}))
console.log('Record delta tests OK')
`,ctx)
