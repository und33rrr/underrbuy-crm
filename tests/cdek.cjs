const assert=require('node:assert/strict')
const vm=require('node:vm')
const ctx=vm.createContext({window:{addEventListener(){}}})
for(const file of ['shipping','cdek'])vm.runInContext(require('fs').readFileSync(__dirname+'/../js/'+file+'.js','utf8'),ctx)
const a={id:'a',product:'Тест',currency:'RUB',clientPrice:100,prepayment:50,cdekText:'Тестов Иван Иванович\n+7 (900) 000-00-00\nРоссия, Москва, ул. Тестовая, 12'}
const b={...a,id:'b',currency:'BYN'}
const [p]=ctx.cdekGroups([a,b])
assert.equal(p.phone,'+79000000000')
assert.equal(p.ids.length,2)
assert.equal(p.balances.RUB,5000)
assert.equal(p.balances.BYN,5000)
for(const bad of [a,{...b,euTrack:'BY123'},{...b,parcel:{}},{...b,cdekText:a.cdekText+'3'},{...b,cdekText:'Тестов Иван'}])assert.throws(()=>ctx.cdekGroups([a,bad]))
console.log('СДЭК · проверены группировка, остатки и повторы')
