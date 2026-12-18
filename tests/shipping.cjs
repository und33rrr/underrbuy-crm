const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const ctx=vm.createContext({window:{addEventListener(){}}})
for(const file of ['../js/shipping.js','demo.js']){
  vm.runInContext(readFileSync(__dirname+'/'+file,'utf8'),ctx)
}
const rows=ctx.demoOrders(30)
const [p]=ctx.groupOrders(rows)
assert.equal(p.ids.length,30)
assert.equal(p.due,15825)
assert.equal(ctx.groupOrders([rows[1]])[0].due,0)
assert.throws(()=>ctx.groupOrders([rows[0],rows[0]]))
for(const patch of [{euTrack:'existing'},{parcel:{started:true}},{currency:'RUB'},{post:''},
  {post:rows[0].post.replace('000000000','123')}]){
  assert.throws(()=>ctx.groupOrders([{...rows[0],...patch}]))
}
assert.throws(()=>ctx.groupOrders([rows[0],{...rows[1],post:rows[1].post.replace('15-2','99')}]))
console.log('Проверки группировки, сумм и отказов пройдены')
