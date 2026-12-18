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
for(const office of ['152 отделение','Отделение № 152','ОПС №0152','152','№152','152 ОПС']){
  for(const address of ['', 'Тестовая ул., 12\n']){
    const post='Тестов Тест Тестович\n+375 (29) 000-00-00\n'+address+office
    const [parcel]=ctx.groupOrders([{...rows[0],post,clientPrice:110,prepayment:0}])
    assert.equal(parcel.office,'152')
    assert.equal(parcel.due,11000)
    if(address)assert.equal(parcel.address,address.trim())
  }
}
for(const bad of ['152/153','ул. Тестовая, 152','0','152 или 153'])
  assert.throws(()=>ctx.groupOrders([{...rows[0],post:rows[0].post.replace(/\n11$/,'\n'+bad)}]),/последней строке/)
assert.throws(()=>ctx.groupOrders([{...rows[0],post:rows[0].post.replace(/\n11$/,'\n554 отделение')}]),/отправителя/)
for(const number of ['+375 (29) 123-45-67','375291234567','8 (029) 123–45–67','(029) 123.45.67','29 123 45 67','+375 (29) 123‑45‑67','(29)123—45—67','80291234567']){
  for(const address of ['Адрес отделения: г. Минск, ул. Тестовая, 1\n','','\n']){
    const post='ФИО: Тестов Иван Иванович\nТелефон: '+number+'\n'+address+'Номер отделения: №152'
    const [parcel]=ctx.groupOrders([{...rows[0],post}])
    assert.equal(parcel.phone,'291234567')
    assert.equal(parcel.office,'152')
    assert.equal(parcel.name,'Тестов Иван Иванович')
    assert.equal(parcel.address,address.trim()?'г. Минск, ул. Тестовая, 1':'Сверьте адрес в Европочте')
  }
}
for(const bad of ['+375 (29) 123-45-6','+380291234567','291234567 331234567','29abc1234567','+291234567'])
  assert.throws(()=>ctx.groupOrders([{...rows[0],post:rows[0].post.replace('000000000',bad)}]),/телефон/)
console.log('Телефоны и шаблоны с адресом и без него проверены')
