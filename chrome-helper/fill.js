(()=>{
const send=msg=>chrome.runtime.sendMessage(msg)
const by=id=>document.getElementById(id)
const host=document.createElement('aside')
host.style='position:fixed;right:10px;bottom:10px;z-index:2147483647;background:white;color:#222;padding:16px;width:280px;font:14px system-ui;box-shadow:0 2px 18px #0003'
document.body.append(host)
const panel=host.attachShadow({mode:'closed'})
panel.innerHTML='<button style="float:right">×</button><b>Европочта · UNDERBUY</b><p></p><div></div>'
panel.querySelector('button').onclick=()=>host.remove()
const out=panel.querySelector('div'), info=panel.querySelector('p')
function button(text,fn){
 const b=document.createElement('button')
 b.textContent=text
 b.onclick=async()=>{b.disabled=true;try{await fn()}catch(err){info.textContent=err.message}}
 out.append(b)
}
function check(ok,msg='Форма изменилась. Остановлено.'){if(!ok)throw Error(msg)}
function set(el,value){
 check(el&&!el.disabled&&!el.readOnly)
 const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set
 setter.call(el,String(value))
 for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
 el.blur()
}
function office(id,n){
 const s=by(id)
 check(s)
 const options=[...s.options].filter(o=>o.textContent.match(/№\s*(\d+)/)?.[1]===n)
 check(options.length===1,'Не найдено однозначное отделение №'+n)
 return options[0]
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function calculate(d){
 check(['postal-type0','postal-sender-type0','postal-delivery-type0'].every(id=>by(id)?.checked),'Выберите посылку, физлицо и ОПС → ОПС')
 const from=office('warehouse-from','554'), to=office('warehouse-to',d.office)
 check(from.textContent.includes('Минск'))
 check(confirm('Сверьте отделение: '+d.address+' / '+to.textContent+'\nНаложенный платёж и предварительная ценность: '+(d.due/100).toFixed(2)+' BYN. Оплата по настройкам сайта.'))
 const cod=by('postal-cash-delivery-checkbox')
 check(cod&&!cod.checked&&!by('postal-cash-declared-value-checkbox')?.checked,'Нужен чистый калькулятор')
 for(const [key,value] of Object.entries({weight:1,length:11,width:11,height:11}))set(by('postal-'+key),value)
 set(by('warehouse-from'),from.value)
 await wait(250)
 set(by('warehouse-to'),office('warehouse-to',d.office).value)
 if(d.due){
   cod.click()
   await wait(350)
   for(const id of ['delivery','declared-value'])set(by('postal-cash-'+id),(d.due/100).toFixed(2))
 }
 await wait(450)
 check(office('warehouse-from','554').selected&&office('warehouse-to',d.office).selected,'Проверьте оба ОПС вручную')
 check(cod.checked===!!d.due)
 for(const key of ['weight','length','width','height'])check(Number(by('postal-'+key).value)===(key==='weight'?1:11))
 if(d.due)for(const id of ['delivery','declared-value'])check(Math.round(Number(by('postal-cash-'+id).value.replace(',','.'))*100)===d.due,'Проверьте денежные поля вручную')
 check(await send({action:'begin',data:d}),'Не удалось связать вкладку. Не отправляйте заявку.')
 info.textContent='Сверьте ОПС, суммы и оплату. Нажмите «Заполнить бланк» на сайте в этой вкладке.'
}
async function recipient(d){
 check(by('postal-reciver-type')?.selectedOptions[0]?.textContent.trim()==='Физическое лицо')
 const names=d.name.split(' '), phone=by('reciver-phone')
 const inputs=[1,2,3].map(n=>by('reciver-name-'+n))
 check(inputs.every(x=>x&&!x.value)&&phone&&!phone.value.replace(/\D/g,'').replace(/^375/,''),'Поля уже заполнены. Проверьте вручную.')
 names.forEach((v,i)=>set(inputs[i],v))
 phone.focus()
 set(phone,'+375 ('+d.phone.slice(0,2)+') '+d.phone.slice(2,5)+'-'+d.phone.slice(5,7)+'-'+d.phone.slice(7))
 await wait(250)
 check(phone.value.replace(/\D/g,'')==='375'+d.phone&&names.every((v,i)=>inputs[i].value===v),'Сверьте ФИО и телефон вручную')
 info.textContent='Сверьте получателя, ОПС №'+d.office+' и суммы. Заявку отправляете только вы.'
}
if(location.pathname==='/calc/'){
 info.textContent='Вставьте данные из CRM (⌘V)'
 const input=document.createElement('input')
 out.append(input)
 input.onpaste=e=>{
  e.preventDefault()
  try{
   const d=JSON.parse(e.clipboardData.getData('text/plain'))
   check(/^[a-f0-9-]{36}$/.test(d.id)&&/^\d{9}$/.test(d.phone)&&/^\d+$/.test(d.office)&&typeof d.address==='string'&&typeof d.name==='string'&&[2,3].includes(d.name.split(' ').length)&&Number.isSafeInteger(d.due)&&d.due>=0)
   out.replaceChildren()
   info.textContent=d.name+' · №'+d.office+' · '+(d.due/100).toFixed(2)+' BYN'
   button('Заполнить калькулятор',()=>calculate(d))
  }catch{info.textContent='Нужны данные выбранной посылки из CRM'}
 }
}else send({action:'read'}).then(d=>{
 if(!d){host.remove();return}
 info.textContent='ОПС №'+d.office+' · '+d.name
 button('Заполнить получателя',()=>recipient(d))
 button('Передать подтверждённый трек',async()=>{
   const t=prompt('После оформления вставьте трек из подтверждения',window.getSelection()?.toString().trim()||'')?.trim().toUpperCase()
   check(t&&/^[A-Z0-9-]{6,40}$/.test(t)&&confirm('Трек '+t+' подтверждён для '+d.name+'?'))
   check(await send({action:'track',track:t}),'Перенесите трек вручную')
   info.textContent='Вернитесь в CRM и подтвердите трек.'
 })
})
})()
