;(async()=>{
 const send=action=>chrome.runtime.sendMessage({action})
 const d=await send('cdekRead')
 if(!d)return
 const panel=document.createElement('aside')
 panel.style='position:fixed;bottom:12px;right:12px;z-index:2147483647;width:300px;background:white;color:#222;padding:16px;box-shadow:0 2px 18px #0003;font:14px system-ui;white-space:pre-line'
 document.body.append(panel)
 const info=document.createElement('div')
 panel.append(info)
 const address=[d.country,d.city,d.address].filter(Boolean).join(', ')
 const query=async fn=>{
   for(let i=0;i<80;i++){
     const found=fn()
     if(found)return found
     await new Promise(resolve=>setTimeout(resolve,200))
   }
   throw Error('Проверьте вход и форму СДЭК вручную.')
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
 const summary='MIN42 → '+address+'\n'+d.name+' · '+d.phone+'\n'
 const controls=()=>find('button,[role="button"]')
 const emptySize=()=>controls().some(b=>b.innerText.trim()==='Указать размеры посылки')
 const tariffs=()=>controls().filter(b=>b.tagName==='DIV'&&b.getAttribute('role')==='button'&&
   b.querySelector('p')?.innerText.trim()==='Стандарт'&&b.getAttribute('aria-disabled')!=='true')
 const selected=b=>b?.classList.contains('border-primary-600')||b?.getAttribute('aria-pressed')==='true'
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 let revision=0
 let verified=''
 function verifyRecipient(){
   const names=find('input[id=fio]'),phones=find('input[id=phone]')
   return names.length===2&&phones.length===2&&names[1].value.trim()===d.name&&phones[1].value.replace(/\D/g,'')===d.phone.slice(1)
 }
 function route(){
   const [from,to]=boxes()
   if(!from||!to||!/^Минск, ул\. Ложинская, 20, оф\.\s*118$/i.test(from.value)||!to.value.trim()||to.getAttribute('aria-expanded')==='true')return ''
   return to.value.trim()
 }
 async function standard(){
   const current=++revision
   verified=''
   info.textContent=summary+'Проверяю тариф после выбора ПВЗ…'
   await pause(900)
   for(let i=0;i<24;i++){
     if(current!==revision)return
     if(route()&&emptySize()&&tariffs().length===1)break
     await pause(200)
   }
   if(current!==revision)return
   const dest=route()
   const stop=reason=>{info.textContent=summary+reason+' Остановлено без отправки.'}
   if(!dest)return stop('Проверьте оба ПВЗ.')
   if(!emptySize())return stop('Проверьте упаковку. Помощник не меняет заданные размеры.')
   const list=tariffs()
   if(list.length!==1)return stop('Нет однозначного тарифа «Стандарт».')
   if(!selected(list[0]))list[0].click()
   await pause(600)
   if(current!==revision)return
   if(route()!==dest||!emptySize()||tariffs().length!==1||!selected(tariffs()[0]))return stop('Выбор «Стандарт» не подтверждён.')
   if(!verifyRecipient())return stop('Сверьте ФИО и телефон.')
   verified=dest
   info.textContent=summary+'Стандарт · без указания размеров. Сверьте ПВЗ, итоговую сумму и плательщика. Оформление вручную.'
 }
 info.textContent=summary+'Проверяю форму…'
 try{
   await query(()=>boxes().length===2)
   if(!emptySize())throw Error('Размеры уже заданы или форма изменилась. Упаковка не изменена.')
   if(boxes()[0].value&&!/Ложинская, 20, оф\.\s*118/i.test(boxes()[0].value))throw Error('В форме другой отправитель или ПВЗ. Проверьте вручную.')
   if(!boxes()[0].value){
     fill(boxes()[0],'Минск, ул. Ложинская, 20, оф.118')
     const from=await query(()=>find('[role=option]').find(o=>/\bMIN42\b/.test(o.innerText)&&o.innerText.includes('Ложинская')))
     ;(from.querySelector('button')||from).click()
     await query(()=>/Ложинская, 20, оф\.\s*118/i.test(boxes()[0]?.value))
   }
   const name=find('input[id=fio]'),phone=find('input[id=phone]')
   if(name.length!==2||phone.length!==2||name[1].value||phone[1].value.replace(/\D/g,'').length>3||boxes()[1].value)throw Error('Сверьте заполненные поля вручную.')
   fill(name[1],d.name)
   fill(phone[1],d.phone)
   info.textContent=summary+'Выберите пункт СДЭК в списке. Тариф «Стандарт» проверяется после выбора.'
   const button=document.createElement('button')
   button.type='button'
   button.textContent='Проверить поля получателя и тариф'
   button.onclick=standard
   panel.append(button)
   document.addEventListener('click',e=>{
     const option=e.target.closest('[role=option]')
     if(option&&/Пункт СДЭК/i.test(option.innerText))standard()
   },true)
   document.addEventListener('keydown',e=>{
     if(e.key==='Enter'&&e.target===boxes()[1]&&e.target.getAttribute('aria-expanded')==='true')standard()
   },true)
   fill(boxes()[1],d.code||address)
   if(d.code&&/^[A-Z]{2,6}[0-9]{1,6}$/.test(d.code)){
     const option=await query(()=>{
       const found=find('[role=option]').filter(o=>o.innerText.split(/\\s+/).includes(d.code)&&/Пункт СДЭК/.test(o.innerText))
       return found.length===1&&found[0]
     })
     const key=s=>s.toLowerCase().replace(/[^а-яёa-z0-9]/gi,'')
     if(key(option.innerText).includes(key(d.address))&&(!d.city||key(option.innerText).includes(key(d.city))))
       (option.querySelector('button')||option).click()
   }
   let clicked=0
   document.addEventListener('click',e=>{
     if(e.isTrusted&&e.target.closest('button')?.innerText.trim()==='Оформить заказ')clicked=Date.now()
   },true)
   const timer=setInterval(async()=>{
     if(verified&&(!route()||route()!==verified||!selected(tariffs()[0])||!emptySize()||!verifyRecipient())&&!clicked){
       verified=''
       info.textContent=summary+'Данные изменились. Повторите проверку перед оформлением.'
     }
     if(!clicked||Date.now()-clicked>90000)return
     const n=location.pathname.match(/^\/lkfl\/order\/(\d{8,20})\/?$/)?.[1]
     if(!n||!document.body.innerText.includes(n))return
     clearInterval(timer)
     if(await chrome.runtime.sendMessage({action:'cdekResult',number:n}))info.textContent='Заказ №'+n+' передан в CRM. Сверьте накладную.'
   },1000)
   setTimeout(()=>clearInterval(timer),1800000)
 }catch(e){info.textContent=summary+e.message}
})()
