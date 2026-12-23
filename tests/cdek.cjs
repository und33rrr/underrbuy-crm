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
const opts={box:'M',point:{code:'MOS1'},goods:'Куртка | 1 | 1 | 100\nФутболка | 2 | 0,5 | 50'}
const group=ctx.cdekGroups([{...a,cdekOptions:opts}])[0]
assert.equal(ctx.goodsTotal(group.goods),'200.00')
assert.equal(group.code,'MOS1')
assert.throws(()=>ctx.cdekGroups([{...a,cdekOptions:{...opts,box:'XS'}}]))
assert.throws(()=>ctx.cdekGroups([{...a,cdekOptions:opts},{...b,cdekOptions:{...opts,box:'L'}}]))
assert.throws(()=>ctx.parseGoods('Куртка | 1 | | 5000'))
assert.equal(ctx.parseGoods('Обувь | 1 | 1 | 5000','3,25')[0].price,162.5)
assert.throws(()=>ctx.parseGoods('Обувь | 1 | 1 | 5000','0'))
