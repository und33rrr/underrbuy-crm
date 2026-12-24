// Offline integration test. Serve the checked-out CRM and carrier fixtures from memory only.
const {chromium}=require('playwright')
const path=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..')
const ext=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'crm-test-'))
fs.cpSync(path.join(root,'chrome-helper'),ext,{recursive:true,filter:f=>!f.endsWith('.private.json')})
fs.writeFileSync(path.join(ext,'sender.private.json'),JSON.stringify({name:'Тестова Анна Ивановна',phone:'+375290000000'}))
const multi=process.env.CDEK_MULTI==='1'
const useProfile=process.env.CDEK_PROFILE==='1'
;(async()=>{
 const context=await chromium.launchPersistentContext('',{executablePath:process.env.TEST_CHROMIUM,headless:true,channel:'chromium',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-extensions-except='+ext,'--load-extension='+ext]})
 try{
 let visits=0,history=0,calculators=0,repeat=false
 await context.route('**/*',route=>{
   const u=new URL(route.request().url())
   if(u.origin==='https://international-order-fields.cdek.ru')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<button onclick="this.hidden=true;this.nextElementSibling.hidden=false">Грузоместа</button><button hidden onclick="this.hidden=true;this.nextElementSibling.hidden=false">Товары</button><div hidden role="dialog"><h3>Товары</h3><section><input name="goodName"><input name="goodCount"><input name="goodWeight"><input name="goodPriceValidatedByDeclaredCost"></section><button onclick="const row=this.previousElementSibling.cloneNode(true);for(const field of row.children)field.value=String();this.before(row)">Добавить товар</button><button onclick="this.dataset.done=1">Продолжить</button></div>'})
   if(u.origin==='https://my.cdek.by')return route.fulfill({contentType:'text/html; charset=utf-8',body:`
     <svg role="button" width="18" height="18"></svg>
     <input role="combobox"><div role="option"><button>MIN42 Ложинская</button></div>
     <input id="phone" value="sender"><input id="fio" value="Отправитель">
     <input role="combobox" id="dest" value="${!useProfile&&++visits===1?'Москва, ул. Тверская, 9, стр.7, оф.7':''}" oninput="if(!this.value)this.dataset.cleared=1;document.querySelector('#hits').hidden=!(this.value&&(!${useProfile}||this.value!=='MSK205')&&(this.dataset.cleared||!this.defaultValue))"><input id="phone" value="${useProfile?'':'+79000000000'}"><input id="fio" value="${useProfile?'':'Тестов Иван Иванович'}">
     <button id="amount" onclick="document.querySelector('#valueEditor').showModal()">${useProfile?'200 Br':'999 ₽'}</button>
     <dialog role="dialog" id="valueEditor">Ценная посылка ₽<input><button onclick="document.querySelector('#amount').innerText=this.previousElementSibling.value+' ₽';this.parentElement.close()">Сохранить</button></dialog>
     <label><input type="checkbox" id="desktop-payer-receiver">Оплатит получатель</label>
     <button id="sizes" onclick="document.querySelector('dialog:not(#valueEditor)').showModal()">${useProfile?'Указать размеры посылки':'Место 1 Коробка XS до 0,5 кг 17 × 12 × 9 см'}</button>
     <dialog role="dialog"><button onclick="this.nextElementSibling.disabled=false">Коробка S до 2 кг</button><button disabled onclick="document.querySelector('#sizes').textContent='Место 1 Коробка S до 2 кг';this.parentElement.close()">Сохранить</button></dialog>
     <div id="hits" hidden><div role="option">ул Тверская, д 9, стр 7 г Москва</div>
     <div role="option"><button onclick="document.querySelector('#dest').value='Москва, ул. Тверская, 9, стр.7, оф.7'">Пункт СДЭК MSK205<br>ул. Тверская, 9, стр.7, оф.7<br>Москва</button></div>
     ${useProfile?'<div role="option">Пункт СДЭК MOS2<br>ул. Тверская, 9, стр.7, оф.7<br>Другой город</div>':''}</div>
     <div role="button" onclick="this.classList.add('border-primary-600');this.dataset.clicked=1"><p>Стандарт</p></div>
     <div role="button" onclick="document.body.dataset.bad=1"><p>Быстро</p></div>
     <button onclick="history.pushState({},'','/lkfl/order/12345678901/');this.nextElementSibling.remove();this.textContent='Заказ №12345678901'">Оформить заказ</button>
     <div role="button" onclick="this.nextElementSibling.src='https://international-order-fields.cdek.ru/modal/test'">Черновик</div><iframe></iframe>`})
   if(u.origin==='http://127.0.0.1:8765'){
     const file=path.join(root,u.pathname==='/'?'index.html':u.pathname)
     if(fs.existsSync(file))return route.fulfill({path:file})
   }
   if(u.href==='https://evropochta.by/history/'){
     history++
     if(repeat){
       const row=(i,day)=>'<li><img alt="Заявка создана"><a href="#test">BY0000000000'+i+'</a> 0'+day+'.01.2026 Тестов Тест Республика Беларусь, г. Витебск, ул. Тестовая, дом 15</li>'
       const extra=JSON.stringify(row(12,2)+row(11,1))
       return route.fulfill({contentType:'text/html; charset=utf-8',body:'<ul>'+row(14,3)+row(13,3)+'</ul><button onclick="expand()">Показать ещё 10</button><script>function expand(){document.querySelector("ul").insertAdjacentHTML("beforeend",'+extra+');document.querySelector("button").remove()}</script>'})
     }
     return route.fulfill({contentType:'text/html; charset=utf-8',body:'<ul><li><img alt="Заявка создана"><a href="#test">BY000000000001</a> 01.01.2026 Тестов Тест Республика Беларусь, г. Витебск <a href="#edit">Редактировать</a></li><li><img alt="Выдано"><div><a href="#old">BY000000000002</a></div> 02.01.2026 Тестов Тест Республика Беларусь, г. Минск</li><li><img alt="Отменено"><a href="#cancel">BY000000000003</a> 03.01.2026 Тестов Тест Республика Беларусь, г. Минск</li></ul>'})
   }
   if(u.pathname==='/order/'){
     return route.fulfill({contentType:'text/html; charset=utf-8',body:'<select id="postal-reciver-type"><option>Физическое лицо</option></select>'+['phone','name-1','name-2','name-3'].map(id=>'<input id="reciver-'+id+'">').join('')+'<button id="submit">Подтвердить</button>'})
   }
   if(u.href==='https://evropochta.by/calc/'){
     calculators++
     const fields=['type0','sender-type0','delivery-type0','cash-delivery-checkbox','cash-declared-value-checkbox']
     return route.fulfill({contentType:'text/html; charset=utf-8',body:'<script>document.addEventListener("change",e=>{if(e.target.type==="radio")document.querySelector("#postal-weight").remove()})</script><label><input type="radio" name="is-reciever-shipping" checked>Отправитель</label>'+ (calculators===3?'<label><input type="radio" name="cash-on-delivery-payer">За счет получателя</label>':'<label><input type="radio" name="is-reciever-shipping">Получатель</label>')+fields.map((f,i)=>'<input type="checkbox" id="postal-'+f+'" '+(i<3?'checked':'')+'>').join('')+
       ['weight','length','width','height'].map(f=>'<input id="postal-'+f+'">').join('')+
       '<a href="/order/?warehouse-from=1&warehouse-to=2&postal-weight=1&postal-length=11&postal-width=11&postal-height=11">Заполнить бланк</a><select id="warehouse-from"><option></option><option value="1">№554 Минск</option></select><select id="warehouse-to"><option></option><option value="2">№11 г. Витебск, пр-т Строителей, 15-2 (м-н &quot;Евроопт&quot;)</option></select>'})
   }
   return route.abort()
 })
 const page=await context.newPage()
 page.setDefaultTimeout(10000)
 page.on('dialog',d=>{if(d.type()==='prompt'&&d.message().includes('фактические данные'))return d.accept('Куртка | 1 | 1 | 5000');if(d.type()==='alert')console.error(d.message());return d.accept()})
 page.on('pageerror',err=>console.error(err.message))
 await page.goto('http://127.0.0.1:8765/')
 for(const id of ['orderPost','editOrderPost']){
   const preview=await page.evaluate(id=>{
     const el=document.getElementById(id)
     el.value='• ФИО полностью Тестов Иван Иванович\n\n• Номер телефона +375 (29) 123-45-67\n\n• Номер отделения Европочты 152\n\n• Адрес отделения (город, улица, дом) г. Брест, ул. Московская, 342'
     el.dispatchEvent(new Event('input',{bubbles:true}))
     return document.getElementById(id+'Preview').textContent
   },id)
   const choice=await page.evaluate(id=>{
     const el=document.getElementById(id)
     el.value='Тестов Иван Иванович\n291234567\nБрест Московская'
     el.dispatchEvent(new Event('input',{bubbles:true}))
     const buttons=[...document.getElementById(id+'Preview').querySelectorAll('button')]
     buttons.find(b=>b.textContent.startsWith('№152 ')).click()
     return [buttons.length,el.value]
   },id)
   assert.deepEqual(choice,[2,'Тестов Иван Иванович\n291234567\nг. Брест, ул. Московская, 342\n152'])
   assert.match(preview,/Тестов Иван Иванович.*291234567.*Московская, 342.*№152/s)
 }
 await page.evaluate(()=>{
   const records=[0,1,2,3].map(i=>['ord_'+i,{parcel:{id:crypto.randomUUID(),ids:['ord_'+i],products:['Пример '+i],started:i===0,name:'Тестов Тест',office:'11',address:'Витебск',due:0}}])
   localStorage.setItem('underrbuy.local.shipping.v2',JSON.stringify(records))
 })
 const other=await context.newPage()
 await other.goto('http://127.0.0.1:8765/')
 await page.bringToFront()
 await page.reload()
 await page.getByText('Заказы',{exact:true}).first().evaluate(el=>el.click())
 const btn=name=>page.getByRole('button',{name}).first()
 const nextOrder=()=>context.waitForEvent('page',{timeout:8000})
 if(process.env.CDEK_ONLY){
   await page.evaluate(()=>{state.orders=[{product:'Тест',clientPrice:100,prepayment:100,currency:'BYN',status:'in_transit'}]})
 }else{
 const start=await btn(/Проверить калькуляторы/).elementHandle()
 await other.bringToFront()
 await page.bringToFront()
 await page.evaluate(()=>navigator.locks.request('underrbuy.local.shipping.v2.runner',()=>true))
 assert(await start.evaluate(el=>el.isConnected),'Кнопка исчезла при смене фокуса')
 await start.click()
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2')).filter(([,r])=>r.parcel.status==='checked').length===3,null,{polling:100,timeout:15000}).catch(async e=>{
   console.error('Calculators',calculators,context.pages().map(p=>p.url()),await page.evaluate(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2')).map(([,r])=>r.parcel.status)))
   throw e
 })
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2')).slice(1).map(([,r])=>r.parcel.status)),['checked','checked','checked'])
 await btn(/Найти треки/).click()
 await btn(/BY000000000002/).waitFor()
 assert.equal(await page.getByRole('button',{name:/BY000000000003/}).count(),0)
 await btn(/BY000000000001/).click()
 await page.waitForFunction(()=>!!JSON.parse(localStorage.getItem("underrbuy.local.shipping.v2"))[0][1].euTrack)
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2'))[0][1].euTrack),'BY000000000001')
 assert.equal(history,1)
 assert.equal(calculators,3)
 await other.close()
 await page.evaluate(()=>{
   const key='underrbuy.local.shipping.v2'
   const records=JSON.parse(localStorage.getItem(key))
   records[1][1].parcel.status='processing'
   records[2][1].parcel.status='queued'
   localStorage.setItem(key,JSON.stringify(records))
 })
 await page.reload()
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2'))[2][1].parcel.status==='paused')
 assert.equal(calculators,3)
 repeat=true
 await page.evaluate(()=>{
   const db=[1,2,3].map(day=>{
     const id='ord_repeat_'+day
     return [id,{parcel:{id:crypto.randomUUID(),ids:[id],products:['Позиция '+day],name:'Тестов Тест',address:'Витебск, улица Тестовая, 15',office:'11',due:0,started:true,startedAt:Date.UTC(2026,0,day,10)}}]
   })
   db[0][1].parcel.ids.push('ord_grouped')
   db[0][1].parcel.products.push('Второй товар')
   db.push(['ord_grouped',db[0][1]])
   localStorage.setItem('underrbuy.local.shipping.v2',JSON.stringify(db))
 })
 await page.reload()
 await page.getByText('Заказы',{exact:true}).first().evaluate(el=>el.click())
 await btn(/Найти треки/).click()
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2'))[2][1].parcel.status==='unknown',null,{polling:100,timeout:30000})
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2')).map(([,r])=>r))
 assert.deepEqual(saved.map(r=>r.euTrack||null),['BY000000000011','BY000000000012',null,'BY000000000011'])
 assert.equal(saved[0].parcel.matchedBy,'name-date-address')
 assert.deepEqual(saved[2].parcel.matches.map(m=>m.track).sort(),['BY000000000013','BY000000000014'])
 await page.reload()
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('underrbuy.local.shipping.v2')).map(([,r])=>r)),saved)
 assert.equal(history,4)
 await page.evaluate(()=>{
   localStorage.setItem('underrbuy.local.shipping.v2','[]')
   state.orders=[1,2].map(n=>({id:'ord_'+n,product:'Авто '+n,clientPrice:100,prepayment:100,currency:'BYN',trackNumber:'CN'+n,status:'in_transit'}))
   const records=state.orders.map((o,i)=>[o.id,{post:'Тестов Тест'+(i?'а':'')+'\n29123456'+i+'\n11'}])
   localStorage.setItem('underrbuy.local.shipping.v2',JSON.stringify(records))
   renderOrders()
   selectCarrier('ord_1','ep',true)
   selectCarrier('ord_2','cdek',true)
   loadSelection()
   const filter=document.getElementById('filterStatus')
   filter.value='selected_cdek'
   renderOrders()
   if(!document.getElementById('prepareSelected').disabled||document.querySelector('#ordersList .card-title').textContent!=='Авто 2')throw Error('CDEK filter')
   filter.value='selected_ep'
   renderOrders()
   if(document.querySelectorAll('#ordersList .card-title').length!==1||document.querySelector('#ordersList .card-title').textContent!=='Авто 1')throw Error('EP filter')
   selectCarrier('ord_2','ep',true)
   if(cdekChosen.size||chosen.size!==2)throw Error('Carrier switch')
   return prepare()
 })
 await page.getByText('Заказы',{exact:true}).first().evaluate(el=>el.click());let opening=nextOrder()
 await btn(/Начать оформление/).click({timeout:3000})
 for(let n=1;n<=2;n++){
   const carrier=await opening
   await carrier.waitForURL(/evropochta.by\/order/, {timeout:8000})
   await carrier.waitForFunction(()=>document.querySelector('#reciver-phone').value.length>8)
   assert.equal(await carrier.inputValue('#reciver-name-1'),'Тестов')
   if(n===1)opening=nextOrder()
   await carrier.evaluate(n=>document.body.insertAdjacentHTML('beforeend','<h3>Спасибо, ваша заявка сформирована</h3>Номер отслеживания – BY00000000004'+n),n)
   await page.waitForFunction(n=>privatePost('ord_'+n).euTrack==='BY00000000004'+n,n,{timeout:8000,polling:150})
 }
 assert.deepEqual(await page.evaluate(()=>state.orders.map(o=>o.trackNumber)),['CN1','CN2'])
 }
 await page.evaluate(()=>{
   document.getElementById('orderCdek').value='Тестов Иван Иванович\n+79000000000\nМосква, ул. Тверская, 9, стр.7, оф.7'
   document.querySelector('#orderCdek').dispatchEvent(new Event('input'))
 })
 await page.waitForFunction(profile=>profile?document.querySelectorAll('#orderCdekOptions button').length===2:document.querySelector('#orderCdekOptions').textContent.includes('Выбран · Пункт СДЭК MSK205'),useProfile,{timeout:15000})
 await page.evaluate(profile=>{
   document.querySelector('#orderCdekUnit').value=profile?'BYN':'RUB'
   if(profile)document.querySelector('#orderCdekOptions button').click()
   if(readCdekOptions('orderCdek').point.code!=='MSK205')throw Error('Wrong CDEK point')
   document.querySelector('#orderCdekBox').value='S'
   document.querySelector('#orderCdekGoods').value=profile?'Куртка | 1 | 1 | 5000':''
   document.querySelector('#orderCdekRate').value='4'
   const id='ord_cdek'
   state.orders.push({...state.orders[0],id,product:'Казаки Saint Laurent 43'})
   const r=readPost()
   r.set(id,{cdekOptions:readCdekOptions('orderCdek'),cdekText:document.getElementById('orderCdek').value})
   writePost(r)
   document.getElementById('filterStatus').value='selected_cdek'
   selectCarrier(id,'cdek',true)
 },useProfile)
 await page.bringToFront()
 if(!useProfile){
   const lines=page.getByLabel('Состав посылки СДЭК')
   assert.equal(await lines.inputValue(),'Обувь | 1 | 0,5 | 5000')
   await lines.fill('')
   assert.equal(await btn(/Открыть СДЭК/).isDisabled(),true)
   await lines.fill(multi?'Обувь | 1 | 0,5 | 3000\nХуди | 1 | 0,5 | 2000':'Обувь | 1 | 0,5 | 5000')
 }
 const choice=page.getByLabel('Отправитель СДЭК')
 await choice.locator('option[value=saved]').waitFor({state:'attached',timeout:4000})
 assert.equal(await choice.inputValue(),'saved')
 if(useProfile)await choice.selectOption('profile')
 const delivery=nextOrder()
 await btn(/Открыть СДЭК/).click()
 let c=await delivery
 if(!useProfile){
   await c.waitForURL(/lkfl\/delivery/)
   await c.close()
   await page.bringToFront()
   const again=nextOrder()
   await btn(/Продолжить заполнение СДЭК/).click()
   c=await again
 }
 await c.getByText('Проверить поля получателя').waitFor({timeout:8000})
 await c.getByText(/Стандарт · коробка S/).waitFor({timeout:18000})
 assert.deepEqual(await c.locator('input').evaluateAll(els=>els.filter(e=>!e.closest('dialog')).slice(0,6).map(e=>e.value)),['Минск, ул. Ложинская, 20, оф.118',useProfile?'sender':'+375290000000',useProfile?'Отправитель':'Тестова Анна Ивановна','Москва, ул. Тверская, 9, стр.7, оф.7','+79000000000','Тестов Иван Иванович'])
 assert.equal(await c.locator('#desktop-payer-receiver').isChecked(),true)
 assert.equal(await c.locator('[data-clicked]').count(),1)
 assert.equal(await c.locator('body[data-bad]').count(),0)
 const frame=c.frameLocator('iframe')
 c.on('dialog',d=>d.accept())
 await frame.getByText(/Сверьте все позиции/).waitFor({timeout:10000})
 assert.equal(await frame.locator('[name=goodName]').first().inputValue(),useProfile?'Куртка':'Обувь')
 assert.equal(await frame.locator('[name=goodPriceValidatedByDeclaredCost]').first().inputValue(),useProfile?'200':multi?'3000':'5000')
 assert.equal(await c.locator('#amount').innerText(),useProfile?'200 Br':'5000 ₽')
 assert.equal(await frame.locator('[name=goodWeight]').first().inputValue(),useProfile?'1':'0,5')
 if(multi)assert.equal(await frame.locator('[name=goodName]').nth(1).inputValue(),'Худи')
 await frame.locator('[data-done]').waitFor({timeout:4000})
 assert.equal(new URL(c.url()).pathname,'/lkfl/delivery/')
 await c.getByText('Оформить заказ').click()
 await page.waitForFunction(()=>privatePost('ord_cdek').cdekJob?.number==='12345678901',null,{timeout:6000,polling:150})
 assert.equal(await page.evaluate(()=>privatePost('ord_cdek').cdekJob.track),undefined)
 await c.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<p>Номер накладной 55555555555</p>'))
 await page.waitForFunction(()=>privatePost('ord_cdek').cdekJob?.track==='55555555555',null,{timeout:6000,polling:150})
 assert.equal(await btn(/Открыть СДЭК/).count(),0)
 console.log('Offline Chrome MV3 test passed')
 }finally{await context.close();fs.rmSync(ext,{recursive:true,force:true})}
})()
