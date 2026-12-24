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
const full='Иванов Иван Иванович',tel='+375 (29) 123-45-67',addr='г. Брест, ул. Московская, 342',ops='отделение №152'
function permutations(xs){
  if(!xs.length)return [[]]
  return xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(rest=>[x,...rest]))
}
for(const fields of permutations([full,tel,addr,ops])){
  for(const joiner of ['\n',', ',' ','; ']){
    const raw=fields.join(joiner)
    const result=ctx.parsePost(raw)
    assert.equal(result,[full,'291234567',addr,'152'].join('\n'),raw)
    assert.equal(ctx.parsePost(result),result)
  }
}
for(const raw of [
 'Телефон: '+tel+' Адрес отделения: '+addr+' ФИО: '+full+' Номер отделения: 152',
 '152 отделение '+tel+' '+full+' '+addr,
 'Европочта №152, '+full+', '+addr+', '+tel,
 full+' '+tel+' №152',
 '152\n'+tel+'\n'+full,
 tel+' '+full+' 152',
 'ул. Московская, 342 '+full+' '+tel+' №152',
 full+' Брест, ул. Московская, 342 '+tel+' №152'
]){
 const parsed=ctx.parsePost(raw)
 assert.ok(parsed,raw)
 const [parcel]=ctx.groupOrders([{...rows[0],post:raw}])
 assert.equal(parcel.office,'152')
 assert.equal(parcel.name,full)
 assert.equal(parcel.phone,'291234567')
}
for(const raw of [
 full+' '+tel+' '+addr,full+' '+tel+' Московская 342',
 full+' '+tel+' '+addr+' №152 №153',full+' '+tel+' '+tel+' №152',
 full+' '+tel+' '+addr+' 152',full+' +375 (29) 123-45-6 №152',
 full+' '+tel+' №152/153',full+' '+tel+' №152, Петров Пётр Петрович'
])assert.throws(()=>ctx.groupOrders([{...rows[0],post:raw}]),raw)
assert.equal(ctx.parsePost(full+' '+tel+' Европочта 152 отделение').split('\n')[3],'152')
assert.equal(ctx.parsePost(full+' '+tel+' ул. Ленина дом №342'),null)
console.log('96 перестановок, свободный формат и неоднозначные сообщения проверены')

// Midnight in Minsk splits batches even when the browser is in a different zone.
const days = [
  {at:Date.parse('2026-12-31T20:59:59Z')},
  {at:Date.parse('2026-12-31T21:00:00Z')},
  {at:0}
]
assert.deepEqual(ctx.shipmentsForDay(days,'2026-12-31'),[days[0]])
assert.deepEqual(ctx.shipmentsForDay(days,'2027-01-01'),[days[1]])
assert.deepEqual(ctx.shipmentsForDay(days,'all'),days)
