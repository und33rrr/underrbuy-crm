;(async()=>{
 const send=action=>chrome.runtime.sendMessage({action})
 const d=await send('cdekRead')
 if(!d&&!await send('cdekReceipt'))return
 const panel=document.createElement('aside')
 panel.style='position:fixed;bottom:12px;right:12px;z-index:2147483647;width:300px;background:white;color:#222;padding:16px;box-shadow:0 2px 18px #0003;font:14px system-ui;white-space:pre-line'
 document.body.append(panel)
 const info=document.createElement('div')
 panel.append(info)
 function receipt(){
   let sent='',busy=false
   const timer=setInterval(async()=>{
     const number=location.pathname.match(/^\/lkfl\/order\/(\d{8,20})\/?$/)?.[1]
     if(!number||busy)return
     const text=document.body.innerText.replace(panel.innerText,'')
     if(!text.includes(number)||/черновик|отмен[её]н/i.test(text))return
     const matches=[...text.matchAll(/(?:номер накладной|накладная|трек[- ]номер|номер для отслеживания)\s*[:№–-]?\s*(\d{8,20})\b/gi)]
     const track=matches.length===1?matches[0][1]:undefined
     if(sent===number+(track||''))return
     busy=true
     try{
       if(await chrome.runtime.sendMessage({action:'cdekResult',number,track,path:location.pathname})){
         sent=number+(track||'')
         info.textContent=track?'Трек передан в CRM · '+track:'Номер заказа передан. Сверьте накладную.'
         if(track)clearInterval(timer)
       }
     }finally{busy=false}
   },900)
   setTimeout(()=>clearInterval(timer),120000)
 }
 if(!d){info.textContent='Сверяю накладную СДЭК';receipt();return}
 const address=[d.country,d.city,d.address].filter(Boolean).join(', ')
 const query=async fn=>{
   for(let i=0;i<80;i++){
     const found=fn()
     if(found)return found
     await new Promise(resolve=>setTimeout(resolve,200))
   }
   throw Error(info.textContent.replace(summary,'').slice(0,80)+' СДЭК не ответил. Нажмите повторную проверку.')
 }
 const find=s=>[...document.querySelectorAll(s)].filter(el=>el.getClientRects().length)
 function fill(el,value){
   if(!el||el.disabled||el.readOnly)throw Error('Поле недоступно')
   el.focus()
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value)
   el.dispatchEvent(new Event('input',{bubbles:true}))
   el.dispatchEvent(new Event('change',{bubbles:true}))
 }
 const boxes=()=>find('input[role=combobox]')
 const summary='Отправитель · '+(d.from?d.from.name+' · …'+d.from.phone.slice(-4):'из личного кабинета')+'\nMIN42 → '+address+'\n'+d.name+' · '+d.phone+'\n'
 const label=el=>(el?.innerText??el?.textContent??'').trim()
 const controls=()=>find('button,[role="button"]')
 const boxLabel=b=>label(b).replace(/\s+/g,' ')
 const parcels=()=>controls().filter(b=>/^Место \d+ /.test(boxLabel(b)))
 const tariffs=()=>controls().filter(b=>b.tagName==='DIV'&&b.getAttribute('role')==='button'&&
   label(b.querySelector('p'))==='Стандарт'&&b.getAttribute('aria-disabled')!=='true')
 const selected=b=>b?.classList.contains('border-primary-600')||b?.getAttribute('aria-pressed')==='true'
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 function points(){
   const result=new Map()
   for(const el of find('[role=option]')){
     const parts=label(el).split('\n').map(s=>s.trim()).filter(Boolean)
     const code=parts[0]?.match(/^Пункт (?:СДЭК|CDEK)\s+([A-Z0-9_-]+)$/i)?.[1]
     if(!code||parts.length<3||code==='MIN42')continue
     result.set(code,{el,code,street:parts[1],city:parts[2],label:parts.slice(0,3).join(' · ')})
   }
   return [...result.values()]
 }
 const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9/-]/g,'')
 if(d.lookup){
   let choices=[],error=''
   try{
     const field=await query(()=>boxes().length===2&&boxes()[1])
     // CDEK restores its last draft even on a newly opened search tab.
     // Request fresh suggestions without clicking or saving any destination.
     if(field.value)fill(field,'')
     await pause(250)
     fill(boxes()[1],d.lookup)
     await pause(900)
     const current=()=>boxes()[1]?.value.trim()===d.lookup.trim()
     if(!current()){
       fill(boxes()[1],'')
       await pause(250)
       fill(boxes()[1],d.lookup)
       await pause(900)
     }
     for(let i=0;i<32&&current()&&!points().length;i++)await pause(250)
     await pause(500)
     if(!current())error='СДЭК восстановил прежний адрес. Нажмите «Обновить список ПВЗ».'
     else{
       choices=points().map(({el,...point})=>point)
       if(!choices.length)error='Нет подсказок ПВЗ для этого адреса. Попробуйте город, улицу и дом без номера офиса.'
     }
   }catch{error=boxes().length===2?'Поле адреса СДЭК недоступно. Повторите поиск.':'Не загрузилась форма СДЭК. Проверьте вход в кабинет.'}
   panel.remove()
   await chrome.runtime.sendMessage({action:'cdekPoints',token:d.token,points:choices,error})
   return
 }
 const payer=()=>document.querySelector('#desktop-payer-receiver')
 const rightBox=()=>parcels().length===1&&boxLabel(parcels()[0]).startsWith('Место 1 Коробка '+d.box+' до ')
 const endpoint=()=>route()&&norm(route())===norm(d.point.city+', '+d.point.street)
 const total=(d.goods||[]).reduce((s,x)=>s+Math.round(x.price*100)*x.count,0)
 const rub=total/100
 function amount(){
   const hits=controls().filter(b=>/^\d+(?:[.,]\d{1,2})?(?:Br|₽)$/.test(label(b).replace(/\s/g,'')))
   if(hits.length!==1)return null
   const raw=label(hits[0]).replace(/\s/g,'')
   return {button:hits[0],unit:raw.endsWith('₽')?'RUB':'BYN',value:Math.round(parseFloat(raw.replace(',','.'))*100)}
 }
 function amountMatches(){
   const a=amount()
   if(!a)return false
   if(a.unit==='RUB'&&a.value!==rub*100)return false
   return !d.goods?.length||((d.unit||'BYN')===a.unit&&total===a.value)
 }
 async function setDeclared(){
   const a=await query(amount)
   if(!d.goods?.length||a.unit!==(d.unit||'BYN'))throw Error('Сверьте валюту товаров в CRM и СДЭК.')
   if(a.unit==='RUB'&&(!Number.isInteger(rub)||rub<999||rub>50000000))throw Error('Проверьте ценность в целых рублях по требованиям формы СДЭК.')
   if(a.unit==='RUB'&&a.value!==total){
     a.button.click()
     const dialog=await query(()=>only(find('[role=dialog]').filter(el=>label(el).includes('Ценная посылка')&&label(el).includes('₽'))))
     const input=only([...dialog.querySelectorAll('input')].filter(el=>el.getClientRects().length))
     if(!input)throw Error('Проверьте поле ценности в ₽')
     fill(input,String(rub))
     input.blur()
     await pause(450)
     if(input.value.replace(/\s/g,'')!==String(rub))throw Error('СДЭК не принял сумму в ₽')
     const save=only([...dialog.querySelectorAll('button')].filter(el=>label(el)==='Сохранить'&&!el.disabled))
     if(!save)throw Error('Сверьте ценность вручную')
     save.click()
     await query(()=>amount()?.unit==='RUB'&&amount().value===rub*100)
     await pause(600)
   }
 }
 const valid=()=>endpoint()&&(!verified||route()===verified&&amountMatches())&&rightBox()&&payer()?.checked&&tariffs().length===1&&selected(tariffs()[0])&&verifyRecipient()
 const only=(items)=>items.length===1?items[0]:null
 async function packageOrder(){
   if(!endpoint())throw Error('Адрес ПВЗ изменился. Сверьте пункт вручную.')
   if(!rightBox()){
     info.textContent=summary+'Выбираю коробку '+d.box+'…'
     await query(()=>parcels().length||controls().some(b=>label(b)==='Указать размеры посылки'))
     const open=parcels().length?only(parcels().filter(b=>parcels().length===1&&/^Место 1 Коробка (XS|S|M|L|XL|XXL) до /.test(boxLabel(b)))):only(controls().filter(b=>label(b)==='Указать размеры посылки'))
     if(!open)throw Error('Проверьте уже выбранную коробку')
     open.click()
     const box=await query(()=>only(controls().filter(b=>label(b).replace(/\s+/g,' ').startsWith('Коробка '+d.box+' до '))))
     const dialog=box.closest('[role=dialog]')
     if(!dialog)throw Error('Не удалось проверить окно упаковки')
     box.click()
     await pause(300)
     const save=await query(()=>only([...dialog.querySelectorAll('button')].filter(b=>label(b)==='Сохранить'&&!b.disabled)))
     save.click()
     await query(rightBox)
   }
   if(!payer()?.checked){
     if(!payer()||payer().disabled||!document.body.innerText.includes('Оплатит получатель'))throw Error('Оплата получателем недоступна')
     payer().click()
     await query(()=>payer()?.checked)
   }
 }
 let revision=0
 let verified=''
 function senderMatches(){
   if(!d.from)return true
   const firstName=find('input[id=fio]')[0],firstPhone=find('input[id=phone]')[0]
   return firstName?.value.trim()===d.from.name&&firstPhone?.value.replace(/\D/g,'')===d.from.phone.slice(1)
 }
 function verifyRecipient(){
   const names=find('input[id=fio]'),phones=find('input[id=phone]')
   return senderMatches()&&names.length===2&&phones.length===2&&names[1].value.trim()===d.name&&phones[1].value.replace(/\D/g,'')===d.phone.slice(1)
 }
 function route(){
   const [from,to]=boxes()
   if(!from||!to||!/^Минск, ул\. Ложинская, 20, оф\.\s*118$/i.test(from.value)||!to.value.trim()||to.getAttribute('aria-expanded')==='true')return ''
   return to.value.trim()
 }
 async function standard(){
   const current=++revision
   verified=''
   await chrome.runtime.sendMessage({action:'cdekVerified',ok:false})
   info.textContent=summary+'Проверяю тариф после выбора ПВЗ…'
   await pause(900)
   try{await packageOrder()}catch(err){info.textContent=summary+err.message;return}
   for(let i=0;i<24;i++){
     if(current!==revision)return
     if(route()&&rightBox()&&tariffs().length===1)break
     await pause(200)
   }
   if(current!==revision)return
   const dest=route()
   const stop=reason=>{info.textContent=summary+reason+' Остановлено без отправки.'}
   if(!dest)return stop('Проверьте оба ПВЗ.')
   if(!rightBox())return stop('Проверьте упаковку. Помощник не меняет заданные размеры.')
   const list=tariffs()
   if(list.length!==1)return stop('Нет однозначного тарифа «Стандарт».')
   if(!selected(list[0]))list[0].click()
   await pause(600)
   if(current!==revision)return
   if(route()!==dest||!valid()||tariffs().length!==1||!selected(tariffs()[0]))return stop('Выбор «Стандарт» не подтверждён.')
   if(!verifyRecipient())return stop('Сверьте ФИО и телефоны отправителя и получателя.')
   await setDeclared()
   if(current!==revision||!valid())return stop('Проверьте тариф и оплату после пересчёта.')
   if(!amountMatches())return stop(amount()?.unit==='RUB'?'Ценность '+rub+' ₽. Проверьте валюту и фактическую сумму товаров в CRM.':'Проверьте валюту и сумму товаров в Br.')
   verified=dest
   await chrome.runtime.sendMessage({action:"cdekVerified",ok:true})
   info.textContent=summary+'Стандарт · коробка '+d.box+' · получатель +20%. Сверьте ПВЗ, итоговую сумму и плательщика. Оформление вручную.'
 }
 async function addresses(){
   info.textContent=summary+'Загружаю адреса…'
   await query(()=>boxes().length===2)
   if(boxes()[0].value&&!/Ложинская, 20, оф\.\s*118/i.test(boxes()[0].value))throw Error('В форме другой отправитель или ПВЗ. Проверьте вручную.')
   if(!boxes()[0].value){
     fill(boxes()[0],'Минск, ул. Ложинская, 20, оф.118')
     const from=await query(()=>find('[role=option]').find(o=>/\bMIN42\b/.test(label(o))&&label(o).includes('Ложинская')))
     ;(from.querySelector('button')||from).click()
     await query(()=>/Ложинская, 20, оф\.\s*118/i.test(boxes()[0]?.value))
   }
   const target=d.point.city+', '+d.point.street
   const match=()=>only(points().filter(p=>p.code===d.code&&norm(p.street)===norm(d.point.street)&&norm(p.city)===norm(d.point.city)))
   info.textContent=summary+'Выбираю ПВЗ '+d.code+'…'
   for(const value of [d.code,target]){
     const field=boxes()[1]
     if(field.value){fill(field,'');await pause(250)}
     fill(boxes()[1],value)
     for(let i=0;i<24;i++){
       await pause(200)
       const hit=match()
       if(!hit)continue
       const item=hit.el.querySelector('button')||hit.el
       item.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))
       if(item.isConnected)item.click()
       for(let j=0;j<12&&!endpoint();j++)await pause(150)
       if(endpoint()){
         await pause(500)
         if(endpoint())return
       }
       break
     }
   }
   throw Error('СДЭК не подтвердил '+d.code+' · '+target+'. Проверьте адрес в CRM.')
 }
 async function contacts(){
   info.textContent=summary+'Сверяю отправителя и получателя…'
   await query(()=>find('input[id=fio]').length===2&&find('input[id=phone]').length===2)
   const name=find('input[id=fio]'),phone=find('input[id=phone]')
   if(name.length!==2||phone.length!==2)throw Error('Поля получателя недоступны.')
   const digits=phone[1].value.replace(/\D/g,'')
   const replaceName=name[1].value.trim()!==d.name
   const replacePhone=digits!==d.phone.slice(1)
   if(d.from){
     if(name[0].value.trim()!==d.from.name)fill(name[0],d.from.name)
     if(phone[0].value.replace(/\D/g,'')!==d.from.phone.slice(1))fill(phone[0],d.from.phone)
     phone[0].blur()
     await pause(450)
     if(!senderMatches())throw Error('СДЭК не принял данные отправителя. Остановлено без отправки.')
   }
   if(replaceName)fill(name[1],d.name)
   if(replacePhone)fill(phone[1],d.phone)
   phone[1].blur()
   await pause(450)
   if(!verifyRecipient())throw Error('СДЭК не принял ФИО или телефон. Сверьте поля.')
 }
 try{
   const button=document.createElement('button')
   button.type='button'
   button.textContent='Проверить поля получателя и тариф'
   panel.append(button)
   async function prepare(){
     button.disabled=true
     verified=''
     try{
       await chrome.runtime.sendMessage({action:'cdekVerified',ok:false})
       await addresses()
       await contacts()
       if(!endpoint())await addresses()
       await standard()
       if(!verified)return
       const getDraft=()=>only(controls().filter(b=>label(b)==='Черновик'||(label(b)==='Заполнить'&&document.body.innerText.includes('Данные для таможни'))))
       for(let n=0;n<20&&!getDraft();n++)await pause(250)
       const draft=getDraft()
       if(draft&&valid())draft.click()
       info.textContent+=' Проверьте черновик → Грузоместа → Товары. Если окно не открылось, откройте его вручную.'
     }catch(err){info.textContent=summary+err.message+' Повторите проверку.'}
     finally{button.disabled=false}
   }
   button.onclick=prepare
   let clicked=false
   document.addEventListener('click',e=>{
     if(e.isTrusted&&label(e.target.closest('button'))==='Оформить заказ'&&verified&&valid()){
       clicked=true
       send('cdekSubmit')
       receipt()
     }
   },true)
   await prepare()
   const timer=setInterval(()=>{
     if(verified&&!clicked&&!valid()){
       verified=''
       chrome.runtime.sendMessage({action:'cdekVerified',ok:false})
       info.textContent=summary+'Параметры изменились. Повторите проверку.'
     }
   },1000)
   setTimeout(()=>clearInterval(timer),1800000)
 }catch(e){info.textContent=summary+e.message}
})()
