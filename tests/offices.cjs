const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const ctx=vm.createContext({window:{addEventListener(){}}})
for(const file of ['offices','shipping'])vm.runInContext(fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8'),ctx)
const dir=vm.runInContext('epDirectory',ctx)
const who='Иванов Иван Иванович\n291234567\n'
for(const [id,address] of Object.entries(dir)){
 const full=who+address+'\n'+id
 assert.equal(ctx.parsePost(who+id),full)
 assert.equal(ctx.parsePost(full),full)
 const parsed=ctx.lookupPost(who+address)
 if(parsed.value)assert.equal(parsed.value,full)
 else assert.ok(parsed.choices.length>1,address)
}
for(const input of ['№152','152 отделение','Московская ул., 342','Брест Московская 342','г. Брест, ул. Московская, 342','ул. Московская 342']){
 assert.equal(ctx.parsePost(who+input),who+dir[152]+'\n152',input)
}
for(const raw of ['Брест Московская 342, Иванов Иван Иванович, +375 (29) 123-45-67','Иванов Иван Иванович 291234567 г. Брест, ул. Московская, 342']){
 assert.equal(ctx.parsePost(raw),who+dir[152]+'\n152',raw)
}
assert.equal(ctx.lookupPost(who+'Брест Московская').choices.length,2)
assert.match(ctx.lookupPost('№152').error,/Московская/)
assert.match(ctx.lookupPost('Московская 342').error,/№152/)
for(const input of ['Брест Московская','Брест Московская 34','Минск Московская 342','№999999','Московская 342\n37','Московская 342/1','Московская 342\n152 или 37']){
 assert.equal(ctx.parsePost(who+input),null,input)
}
console.log('Проверено отделений:',Object.keys(dir).length)
const order={product:'Тест',currency:'BYN',clientPrice:100,prepayment:0}
assert.throws(()=>ctx.groupOrders([{...order,id:'a',post:who+'Московская 342\n37'}]),/не совпадают/)
const combined=ctx.groupOrders([{...order,id:'a',post:who+'152'},{...order,id:'b',post:who+'Московская 342'}])
assert.equal(combined.length,1)
assert.equal(combined[0].due,20000)
for(const sep of [' ',': ',' — ',' - ']){
 for(const label of ['Адрес отделения Европочты','Адрес отделения (город, улица, дом)']){
   const fields=['ФИО полностью'+sep+'Иванов Иван Иванович','Номер телефона'+sep+'+375 (29) 123-45-67','Номер отделения Европочты'+sep+'№152',label+sep+'Брест Московская 342']
   const msg=fields.map(f=>'• '+f).join('\n\n')
   const expected=who+dir[152]+'\n152'
   assert.equal(ctx.parsePost(msg),expected)
   assert.equal(ctx.parsePost('Для оформления отправки Европочтой пришлите, пожалуйста, данные одним сообщением:\n\n'+msg+'\n\nДоставка оплачивается при получении 🤝'),expected)
   assert.equal(ctx.parsePost(msg.replace('№152','')),expected)
   assert.equal(ctx.parsePost(msg.replace('Брест Московская 342','')),expected)
   assert.equal(ctx.parsePost(msg.replace('№152','№37')),null)
   assert.equal(ctx.parsePost(msg+'\n• Номер телефона 291234567'),null)
 }
}
