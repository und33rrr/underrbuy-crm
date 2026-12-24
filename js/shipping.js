// These records are never merged into the synced state or generic JSON backup.
const postKey='underrbuy.local.shipping.v2'
function readPost(){return new Map(JSON.parse(localStorage.getItem(postKey)||'[]'))}
function privatePost(id){return readPost().get(id)||{}}
function writePost(records){localStorage.setItem(postKey,JSON.stringify([...records]))
  window.dispatchEvent(new Event('underrbuy-change'))
}
window.addEventListener('underrbuy-change',rememberShipments)
window.addEventListener('underrbuy-refresh',()=>{rememberShipments();renderOrders()})
function storeAddress(id,field){
  const records=readPost(), record=records.get(id)||{}
  if(record.parcel&&!record.euTrack) throw Error('Посылка в очереди')
  record.cdekOptions=readCdekOptions(field.replace(/Post$/, 'Cdek'))
  record.cdekText=document.getElementById(field.replace(/Post$/, "Cdek")).value.trim()
  record.post=normalizePost(document.getElementById(field))
  records.set(id,record)
  writePost(records)
}
function localRows(){
  const records=readPost()
  return state.orders.map(({post,parcel,euTrack,cdekJob,cdekText,cdekOptions,...o})=>({...o,...records.get(o.id)}))
}
window.addEventListener('storage',e=>{if(e.key===postKey){rememberShipments();renderOrders()} else if(e.key===shipmentTimeKey)renderShipmentHistory(readPost())})
const selectionKey='underrbuy.shipping.selection.v1'
const chosen=new Set(), cdekChosen=new Set()
let visibleOrders=null
function loadSelection(){
  chosen.clear()
  cdekChosen.clear()
  const saved=JSON.parse(window.localStorage?.getItem(selectionKey)||'{}')
  for(const id of saved.ep||[])chosen.add(id)
  for(const id of saved.cdek||[])if(!chosen.has(id))cdekChosen.add(id)
}
loadSelection()
window.addEventListener('storage',e=>{
  if(e.key===selectionKey){loadSelection();renderOrders()}
})
function saveSelection(){
  localStorage.setItem(selectionKey,JSON.stringify({ep:[...chosen],cdek:[...cdekChosen]}))
}
function selectCarrier(id,carrier,checked){
  chosen.delete(id)
  cdekChosen.delete(id)
  if(checked)(carrier==='ep'?chosen:cdekChosen).add(id)
  saveSelection()
  renderOrders()
}
function normalizePhone(raw) {
  const digits=raw.replace(/[\s().\p{Pd}\u2212\u200b\u200e\u200f]/gu,'')
  const match=digits.match(/^(?:\+?375|80|0)?(\d{9})$/)
  return match?match[1]:raw
}
const personPattern=/^\p{L}[\p{L}’'-]*(?: \p{L}[\p{L}’'-]*){1,2}$/u
const phonePattern=/(?<![\d+])(?:\+?375|8[ (.-]*0|0)?[ ().-]*(?:25|29|33|44|17)(?:[ ().-]*\d){7}(?!\d)/g
const officePattern=/(?<![\p{L}\d])(?:(?:номер\s+отделения|отделение|опс|европочта|европочты)\s*:?\s*№?\s*|№\s*)0*([1-9]\d{0,5})(?![\p{L}\d/])/giu
const officeAfter=/(?<![\d/])0*([1-9]\d{0,5})\s*(?:отделение|опс|европочта|европочты)(?!\p{L})/giu
function parseMessage(raw,addressOnly=false){
  if(raw.length>1500)return
  let text=raw.replace(/[\p{Pd}\u2212]/gu,'-').replace(/[\u200b\u200e\u200f]/g,'').replace(/[^\S\n]+/g,' ')
    .replace(/(?:номер телефона|телефон|тел\.?|фио|адрес(?: отделения)?)\s*:\s*/gi,'\n')
  const phones=[...text.matchAll(phonePattern)]
  if(phones.length!==1)return
  const phone=normalizePhone(phones[0][0])
  if(!/^\d{9}$/.test(phone))return
  const cut=m=>text.slice(0,m.index)+'\n'+text.slice(m.index+m[0].length)
  text=cut(phones[0])
  text=text.replace(/европочт[ауы]?\s*:?\s*(?=№?\s*\d+\s*(?:отделение|опс))/gi,'')
  const marked=[...text.matchAll(officePattern)]
  const offices=marked.length?marked:[...text.matchAll(officeAfter)]
  if(offices.length>1)return
  let office=offices[0]?.[1]
  if(office){
    const token=offices[0]
    if(/(?:дом|д\.)\s*$/i.test(text.slice(0,token.index)))return
    text=cut(token)
  }
  if(/№|отделени[ея]|(?<!\p{L})опс(?!\p{L})|\+|\d{7}/iu.test(text))return
  text=text.replace(/европочт[ауы]?/gi,'\n')
  if(addressOnly&&office)return
  if(!office&&!addressOnly){
    // A standalone line or a lone number without any address can identify an office.
    let nums=[...text.matchAll(/^[ ]*0*([1-9]\d{0,5})[ ]*$/gm)]
    if(!nums.length&&!/[а-яё]\s*,?\s*(?:ул\.|улица|пр-т|проспект|дом|д\.)/iu.test(text)){
      nums=[...text.matchAll(/(?<!\S)0*([1-9]\d{0,5})(?=\s|$)/g)]
      if((text.match(/\d+/g)||[]).length!==1)return
    }
    if(nums.length!==1)return
    office=nums[0][1]
    text=cut(nums[0])
  }
  const clean=s=>s.trim().replace(/^[,;:|\s-]+|[,;:|\s-]+$/g,'').replace(/\s+/g,' ')
  const parts=text.split(/[\n,;|]+/).map(clean).filter(Boolean)
  const street=/^(?:г\.|город |ул\.|улица |пр-т |проспект |пер\.|переулок |бульвар |дом |д\.)/i
  const candidates=[]
  for(const [i,s] of parts.entries()){
    if(street.test(s))continue
    if(personPattern.test(s))candidates.push({i,name:s,rest:''})
    else {
      const match=s.match(/^(.+?)\s+((?:г\.|город |ул\.|улица |пр-т |проспект |пер\.|переулок ).*)$/i)
        ||s.match(/^(\S+ \S+ \S+(?:вич|вна|ична)) (.+)$/i)
      if(match&&personPattern.test(match[1]))candidates.push({i,name:match[1],rest:match[2]})
      const tail=s.match(/^(.+\d[\p{L}]?)\s+(\p{L}[\p{L}’'-]*(?: \p{L}[\p{L}’'-]*){1,2})$/u)
      if(tail)candidates.push({i,name:tail[2],rest:tail[1]})
    }
  }
  if(candidates.length!==1)return
  const {i,name,rest}=candidates[0]
  parts[i]=rest
  const address=parts.filter(Boolean).join(', ')
  if(address&&(!/\p{L}/u.test(address)||!/\d/.test(address)||!addressOnly&&!offices.length&&!raw.includes('\n')))return
  return [name,phone,address||'Сверьте адрес в Европочте',office]
}
function parseFields(raw){
  const standard=standardPost({value:raw})
  const [name,phone,address,office,...extra]=standard.split('\n')
  const valid=!extra.length&&personPattern.test(name)&&/^\d{9}$/.test(phone)&&address&&/^[1-9]\d{0,5}$/.test(office)
  if(valid&&epIndex.some(o=>o.id===office&&o.address===address))return standard
  if(valid&&!/\d{7}|№\s*\d+|отделение\s*\d+/i.test(address))return standard
  if(valid)return null
  const parsed=parseMessage(raw)
  if(parsed)return parsed.join('\n')
  return null
}
// Match complete building numbers, including unit suffixes. Partial matches are suggestions only.
function officeKey(s){
  return s.toLowerCase().replace(/ё/g,'е').replace(/\s*\([^()]*\)\s*$/,'')
    .replace(/(?:^|[\s,])(?:республика беларусь|город|г|аг|гп|п|деревня|д|дом|ул|улица)(?=[.,\s])/gu,' ')
    .replace(/проспект|пр-т|просп\./g,'пр-т').replace(/переулок/g,'пер')
    .replace(/[.,№]/g,' ').replace(/\s*([/-])\s*/g,'$1').replace(/\s+/g,' ').trim()
}
const epIndex=typeof epDirectory==='undefined'?[]:Object.entries(epDirectory).map(([id,address])=>{
  const full=officeKey(address)
  const street=officeKey(address.split(',').slice(1).join(','))
  return {id,address,full,street}
})
function searchOffices(address){
  const key=officeKey(address)
  if(!key)return []
  const exact=epIndex.filter(o=>o.full===key||o.street===key)
  if(exact.length)return exact
  return epIndex.filter(o=>key.split(' ').every(word=>o.full.split(' ').includes(word)))
}
function recipientTemplate(raw){
  const labels=[
    /^фио(?:\s+полностью)?(?=[\s:—–-]|$)/i,
    /^(?:номер\s+)?телефона?(?=[\s:—–+(\d-]|$)/i,
    /^адрес\s+отделения(?:\s+европочты)?(?:\s*\(город,\s*улица,\s*дом\))?/i,
    /^номер\s+отделения(?:\s+европочты)?/i
  ]
  const fields=new Map()
  let other=false
  for(const line of raw.split(/[\r\n•●▪]+/)){
    const text=line.trim().replace(/^[-–—*]\s+/,'')
    if(!text||/^Для оформления отправки Европочтой пришлите, пожалуйста, данные одним сообщением:$/i.test(text)||
       /^Доставка оплачивается при получении[.!]?\s*(?:🤝)?$/i.test(text))continue
    const i=labels.findIndex(re=>re.test(text))
    if(i<0){other=true;continue}
    if(fields.has(i))return {error:'Один из пунктов повторяется. Вставьте данные одного получателя.'}
    fields.set(i,text.replace(labels[i],'').replace(/^[\s:—–-]+/,'').trim().replace(/\s+/g,' '))
  }
  if(fields.size<3||!fields.has(0)||!fields.has(1))return
  if(other)return {error:'Проверьте лишние строки. Впишите данные сразу после каждого пункта.'}
  const name=fields.get(0),phone=normalizePhone(fields.get(1)),address=fields.get(2)||'',number=fields.get(3)||''
  if(!personPattern.test(name)||!/^\d{9}$/.test(phone))return {error:'Проверьте ФИО и телефон в шаблоне.'}
  const office=number.match(/^(?:ОПС|отделение)?\s*№?\s*0*([1-9]\d{0,5})\s*(?:отделение|ОПС)?$/i)?.[1]
  if(number&&!office)return {error:'Проверьте номер отделения в шаблоне.'}
  if(!office&&!address)return {error:'Заполните номер или адрес отделения.'}
  return {fields:[name,phone,address,office]}
}
function lookupPost(raw){
  const template=recipientTemplate(raw)
  if(template?.error)return template
  const standard=parseFields(raw)
  if(!epIndex.length)return {value:standard}
  const text=raw.trim()
  const number=text.match(/^(?:номер отделения|отделение|опс|европочта)?\s*:?\s*№?\s*0*([1-9]\d{0,5})\s*(?:отделение|опс)?$/i)
  let fields=template?.fields||standard?.split('\n')
  if(!number&&!template){
    const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
    if((!fields||epIndex.some(o=>o.address===lines[2]))&&lines.length===3&&personPattern.test(lines[0])&&/^\d{9}$/.test(normalizePhone(lines[1])))
      fields=[lines[0],normalizePhone(lines[1]),lines[2]]
    else if(!fields)fields=parseMessage(raw,true)
  }
  const [name,phone,address,id]=fields||['','',number?'':text,number?.[1]]
  const missing=!address||address==='Сверьте адрес в Европочте'
  const matches=missing?[]:searchOffices(address)
  const key=officeKey(address)
  const exact=matches.filter(o=>o.full===key||o.street===key)
  const byId=id&&epIndex.find(o=>o.id===id)
  const pick=byId||(!id&&exact.length===1&&/\d/.test(key)&&/\p{L}/u.test(key)?exact[0]:null)
  const result={name,phone,choices:matches}
  if(id&&!byId)return {...result,error:'Отделения №'+id+' нет в справочнике. Проверьте номер в Европочте.'}
  if(byId&&!missing&&!matches.includes(byId)){
    return {...result,choices:[byId,...matches],error:'Номер и адрес не совпадают. Сверьте отделение с клиентом.'}
  }
  if(!pick)return {...result,error:matches.length?'Уточните адрес или выберите отделение.':'Укажите ФИО, телефон и номер отделения с № либо адрес с улицей и домом.'}
  if(!name||!phone)return {...result,choices:[],error:'№'+pick.id+' · '+pick.address+'\nДля оформления добавьте ФИО и телефон.'}
  return {value:[name,phone,pick.address,pick.id].join('\n')}
}
function parsePost(raw){return lookupPost(raw).value||null}
function normalizePost(el){
  const formatted=parsePost(el.value)
  if(formatted)el.value=formatted
  return el.value
}
function previewPost(el){
  const hint=document.getElementById(el.id+'Preview')
  if(!el.value.trim()){hint.textContent='';return}
  const {value:parsed,error,choices,name:client,phone:tel}=lookupPost(el.value)
  if(!parsed){
    hint.textContent=error||'Проверьте данные получателя.'
    if(choices?.length>10)hint.textContent+='\nНайдено отделений: '+choices.length+'. Уточните город и улицу.'
    else for(const o of choices||[]){
      const button=document.createElement('button')
      button.type='button'
      button.className='btn'
      button.style.cssText='display:block;white-space:normal;height:auto;text-align:left;margin-top:5px'
      button.textContent='№'+o.id+' · '+o.address
      button.disabled=!client||!tel
      button.onclick=()=>{
        el.value=[client,tel,o.address,o.id].join('\n')
        previewPost(el)
      }
      hint.append(button)
    }
    return
  }
  const [name,phone,address,office]=parsed.split('\n')
  hint.textContent='Проверьте данные\nФИО · '+name+'\nТелефон · +375 '+phone+'\nАдрес · '+address+'\nОтделение · №'+office
}
function standardPost(el) {
  const lines = el.value.trim().split(/\r?\n/).map(x=>x.trim().replace(/\s+/g,' '))
  if(lines.length===4&&!lines[2])lines.splice(2,1)
  if(lines.length===3||lines.length===4) {
    lines[0]=lines[0].replace(/^ФИО\s*:\s*/i,'')
    lines[1]=normalizePhone(lines[1].replace(/^(?:телефон|номер телефона|тел\.?)\s*:\s*/i,''))
    if(lines.length===4)lines[2]=lines[2].replace(/^адрес(?: отделения)?\s*:\s*/i,'')
    lines[lines.length-1]=lines.at(-1).replace(/^(?:номер отделения|отделение|ОПС)\s*:\s*/i,'')
    const m=lines.at(-1).match(/^(?:ОПС|отделение)?\s*№?\s*0*([1-9]\d{0,5})\s*(?:отделение|ОПС)?$/i)
    if(m){
      if(lines.length===3)lines.splice(2,0,'Сверьте адрес в Европочте')
      lines[3]=m[1]
    }
  }
  return el.value=lines.join('\n')
}
function cents(n) {
  const v=Math.round(n*100)
  if(!Number.isSafeInteger(v)||typeof n!=='number'||n<0||Math.abs(n*100-v)>1e-6) throw Error('Проверьте суммы BYN')
  return v
}
function groupOrders(rows) {
  const ids=new Set(), groups=new Map(), seen=new Map()
  for(const o of rows) {
    if(ids.has(o.id)||o.cdekJob||o.parcel||o.euTrack||['completed','sent_to_client'].includes(o.status)) throw Error('Повтор или уже отправлено')
    ids.add(o.id)
    const {value:parsed,error}=lookupPost(o.post||'')
    if(error)throw Error(o.product+' — '+error)
    const [name,phone,address,office,...extra]=(parsed||standardPost({value:o.post||''})).split('\n')
    const fail=msg=>{throw Error(o.product+' — '+msg)}
    if(extra.length||address===undefined)fail('Не удалось разобрать сообщение. Укажите номер отделения с № и проверьте ФИО и телефон. Можно ввести поля отдельными строками.')
    if(!personPattern.test(name))fail('В первой строке укажите фамилию и имя, при наличии — отчество.')
    if(!/^\d{9}$/.test(phone))fail('Во второй строке укажите телефон из 9 цифр или номер с +375.')
    if(!address)fail('Укажите адрес отделения или удалите пустую строку перед номером.')
    if(!/^[1-9]\d{0,5}$/.test(office))fail('В последней строке укажите одно отделение, например «152», «ОПС №152» или «152 отделение».')
    if(!parsed)fail('Неоднозначные данные. Проверьте телефон и номер отделения.')
    if(office==='554')fail('Отделение получателя совпадает с отделением отправителя №554.')
    if(o.currency!=='BYN')fail('Для оформления нужна цена в BYN.')
    if(!(o.clientPrice>0))fail('Укажите цену для клиента больше нуля.')
    const key=[name.toLowerCase(),phone,office,address.toLowerCase()].join('|')
    for(const k of ['n'+name.toLowerCase(),'p'+phone]) {
      if(seen.has(k)&&seen.get(k)!==key) throw Error('Расходятся данные получателя — '+o.product)
      seen.set(k,key)
    }
    const p=groups.get(key)||{name,phone,address,office,ids:[],products:[],due:0}
    p.ids.push(o.id)
    p.products.push(o.product)
    p.due+=Math.max(0,cents(o.clientPrice)-cents(o.prepayment))
    if(!Number.isSafeInteger(p.due)) throw Error('Проверьте сумму')
    groups.set(key,p)
  }
  return [...groups.values()]
}
function postControls(o) {
  o={id:o.id,...privatePost(o.id)}
  if(o.cdekJob)return o.cdekJob.track?'<button class="btn" onclick="navigator.clipboard.writeText(this.innerText)">'+esc(o.cdekJob.track)+'</button> · СДЭК':'СДЭК · сверить заказ'
  if(o.euTrack) return '<button class="btn" onclick="navigator.clipboard.writeText(this.innerText)"> '+esc(o.euTrack)+'</button>'
  if(o.parcel) return o.parcel.started?'Европочта · нужна сверка':'Европочта · подготовлено'
  if(!/^ord_\w+$/.test(o.id)) return ''
  return `<label><input type="checkbox" ${chosen.has(o.id)?'checked':''} onchange="selectCarrier('${o.id}','ep',this.checked)"> Европочта</label>
    <label title="Предпросмотр СДЭК"><input type="checkbox" ${cdekChosen.has(o.id)?'checked':''} onchange="selectCarrier('${o.id}','cdek',this.checked)"> СДЭК</label>
    <details><summary style="cursor:pointer">Уже оформлено</summary>
    <input class="input" placeholder="Трек Европочты" id="existing-${o.id}" maxlength="26">
    <button class="btn" onclick="attachExisting('${o.id}')">Сохранить трек без заявки</button></details>`
}
function attachExisting(id){
  const track=document.getElementById('existing-'+id).value.trim().toUpperCase()
  if(!/^BY\d{6,24}$/.test(track))return alert('Введите номер Европочты BY и цифры')
  return changePost(rows=>{
    const o=rows.find(x=>x.id===id)
    if(!o||o.cdekJob||o.parcel||o.euTrack||[...readPost().values()].some(r=>r.euTrack?.toUpperCase()===track))
      throw Error('Заказ уже связан с посылкой или трек занят')
    o.parcel={id:crypto.randomUUID(),ids:[id],products:[o.product],status:'created',matchedBy:'manual'}
    o.euTrack=track
  })
}
function pending(rows) {
  return [...new Map(rows.filter(o=>o.parcel&&!o.euTrack).map(o=>[o.parcel.id,o.parcel])).values()]
}
function amount(p){return p.due?(p.due/100).toFixed(2)+' BYN':'без наложенного'}
function refreshPost(filtered) {
  const handles=new Map(state.orders.map(o=>[o.id,o.telegram]))
  const records=readPost()
  renderShipmentHistory(records)
  let changed=false
  for(const set of [chosen,cdekChosen])for(const id of set){
    if(records.get(id)?.cdekJob||records.get(id)?.parcel||records.get(id)?.euTrack){set.delete(id);changed=true}
  }
  if(changed)saveSelection()
  visibleOrders=new Set(filtered.map(o=>o.id))
  const count=filtered.filter(o=>chosen.has(o.id)).length
  const cdek=filtered.filter(o=>cdekChosen.has(o.id)).length
  const btn=document.getElementById('prepareSelected')
  btn.disabled=!count
  btn.textContent='Оформить выбранные · Европочта ('+count+')'
  document.getElementById('selectionInfo').textContent='В текущем списке · СДЭК '+cdek+' (предпросмотр)'
  renderCdek(filtered)
  document.getElementById('parcels').innerHTML=pending(localRows()).map((p,i)=>
    `<div class="card">${esc(p.products.join(', ')+' · '+p.ids.map(id=>handles.get(id)).filter(Boolean).join(', '))}<br>${esc([p.name,p.phone,p.address,'ОПС №'+p.office].join(' · '))}<br>
    Минск №554 → №${esc(p.office)} · 1 кг · 11×11×11 см · оплата по настройке сайта, в отделении попросите оплату получателем · ${amount(p)}<br>
    ${['queued','paused','processing','login','ready','submitting'].includes(p.status)?'Задание в очереди · см. панель помощника':p.started?'Статус неизвестен. Сверьте историю Европочты. <input class="input" readonly placeholder="Трек из помощника" id="ep-'+p.id+'"> <button class="btn" onclick="finishPost('+i+')">Внести подтверждённый трек</button>':
    '<button class="btn" onclick="openPost('+i+')">Вручную · скопировать и открыть Европочту</button> <button class="btn" onclick="cancelPost('+i+')">Убрать</button>'}</div>`).join('')
}
async function changePost(fn) {
  try {
    await navigator.locks.request(postKey,()=>{
      const rows=localRows(), records=readPost()
      fn(rows)
      for(const {id,post,parcel,euTrack} of rows) {
        if(post||parcel||euTrack||records.has(id)) records.set(id,{...records.get(id),post,parcel,euTrack})
      }
      writePost(records)
      renderOrders()
    })
    return true
  } catch(e){alert(e.message);return false}
}
function prepare(){

  const ids=new Set([...chosen].filter(id=>!visibleOrders||visibleOrders.has(id)))
  if(!ids.size)return alert('Выберите заказы Европочты в текущем списке')
  const batch=crypto.randomUUID()
  return changePost(rows=>{
    const selected=rows.filter(o=>ids.has(o.id))
    if(!selected.length||selected.length!==ids.size)throw Error('Выбор изменился')
    const groups=groupOrders(selected)
    for(const g of groups) {
      const parcel={...g,batch,id:crypto.randomUUID()}
      for(const o of rows) if(g.ids.includes(o.id)) o.parcel=parcel
    }
  })
}
function updateParcel(rows,p,action,starting=false) {
  const members=rows.filter(o=>o.parcel?.id===p.id)
  if(members.some(o=>['queued','paused','processing','login','ready','submitting'].includes(o.parcel.status)||o.parcel.op!==p.op))throw Error('Состояние задания изменилось')
  if(members.length!==p.ids.length||members.some(o=>!p.ids.includes(o.id)||o.euTrack||!!o.parcel.started!==!!p.started)) throw Error('Проверьте состав посылки')
  if(starting){
    const [fresh]=groupOrders(members.map(o=>({...o,parcel:null})))
    if(fresh.ids.length!==members.length||['name','address','office','phone','due','products'].some(k=>JSON.stringify(fresh[k])!==JSON.stringify(p[k]))) throw Error('Заказы изменились. Уберите черновик и соберите заново.')
  }
  members.forEach(action)
}
function cancelPost(i){
  const p=pending(localRows())[i]
  if(!p.started) return changePost(rows=>updateParcel(rows,p,o=>delete o.parcel))
}
async function openPost(i){
  const p=pending(localRows())[i]
  if(!p||p.started||!confirm('Проверили состав и сумму? После перехода повтор заблокирован до сверки трека.')) return
  if(!await changePost(rows=>updateParcel(rows,p,o=>{o.parcel.started=true;o.parcel.status='unknown';o.parcel.startedAt=Date.now()},true))) return
  const {name,phone,address,office,due,id}=p
  try {await navigator.clipboard.writeText(JSON.stringify({name,phone,address,office,due,id}))}
  catch {alert('Буфер обмена недоступен. Перенесите данные вручную.')}
  window.open('https://evropochta.by/calc/','_blank','noopener')
}
async function finishPost(i){
  const p=pending(localRows())[i]
  if(!p||!p.started||!confirm('В истории есть оформленная посылка, ОПС и сумма совпадают?')) return
  const track=prompt('Трек из подтверждения Европочты',document.getElementById('ep-'+p.id)?.value||'')?.trim().toUpperCase()
  if(!track) return
  if(!/^[A-Z0-9-]{6,40}$/.test(track)||[...readPost().values()].some(o=>o.euTrack===track)) return alert('Некорректный или повторный трек')
  if(await changePost(rows=>{
    if([...readPost().values()].some(o=>o.euTrack===track)) throw Error('Повтор трека')
    updateParcel(rows,p,o=>{o.euTrack=track;o.parcel.status='created';o.parcel.matches=[]})
  })) exportPost(p.batch)
}
function exportPost(batch, parcelIds){
  const lines=new Map()
  for(const {parcel:p,euTrack:t} of localRows()) if(t&&p&&(!batch||batch===p.batch))
    lines.set(p.id,[p.products.join(', '),'Европочта',t,'Оформлено'].map(x=>x.replace(/\s+/g,' ')).join(' | '))
  const a=document.createElement('a')
  const output=parcelIds ? parcelIds.filter(id=>lines.has(id)).map(id=>lines.get(id)) : [...lines.values()]
  a.href=URL.createObjectURL(new Blob([output.join('\r\n')],{type:'text/plain;charset=utf-8'}))
  a.download='Европочта-'+Date.now()+'.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}

// Validate the currently displayed batch again against fresh CRM prices under lock.
window.addEventListener('underrbuy-launch',async e=>{
  const ids=JSON.parse(e.detail)
  const list=pending(localRows()).filter(p=>ids.includes(p.id))
  if(!list.length||list.length!==ids.length||list.some(p=>p.started))return
  const run=crypto.randomUUID()
  if(await changePost(rows=>{
    if(rows.some(o=>['ready','submitting'].includes(o.parcel?.status)))throw Error('Уже есть активная партия')
    for(const p of list)updateParcel(rows,p,o=>{
      Object.assign(o.parcel,{dispatch:run,status:'ready'})
    },true)
  }))window.dispatchEvent(new CustomEvent('underrbuy-ready',{detail:run}))
})

// Keep receipt times outside carrier records: the helper compares whole jobs
// before resuming them. Never date a historical record simply on page load.
function shipmentGroups(records, orders) {
  const groups = {ep:new Map(), cdek:new Map()}
  for (const order of orders) {
    const row = records.get(order.id)
    if (!row) continue
    for (const carrier of ['ep','cdek']) {
      const job = carrier==='ep' ? row.parcel : row.cdekJob
      const track = carrier==='ep' ? row.euTrack : job?.track
      const number = carrier==='cdek' && job?.number
      if (!track && !number) continue
      const key = carrier + ':' + (job?.id || track || number)
      if (!groups[carrier].has(key)) {
        groups[carrier].set(key, {
          key, track, number, parcelId:job?.id, products:[], handles:new Set(),
          at:carrier==='ep' && Number.isSafeInteger(job?.startedAt) ? job.startedAt : 0
        })
      }
      const entry = groups[carrier].get(key)
      entry.products.push(order.product)
      if (order.telegram) entry.handles.add(order.telegram)
    }
  }
  return groups
}

const shipmentTimeKey = 'underrbuy.shipping.received.v1'
function shipmentTimes() {
  try { return new Map(JSON.parse(localStorage.getItem(shipmentTimeKey)||'[]')) }
  catch { return new Map() }
}
let knownShipments
function rememberShipments() {
  const times = shipmentTimes()
  const records = readPost()
  const groups = shipmentGroups(records, Array.from(records.keys(),id=>({id})))
  const current = new Set()
  let changed = false
  for (const list of Object.values(groups)) for (const item of list.values()) {
    current.add(item.key)
    if (knownShipments && !knownShipments.has(item.key) && !times.has(item.key) && !item.at) {
      times.set(item.key,Date.now())
      changed = true
    }
  }
  knownShipments = current
  if (changed) {
    try { localStorage.setItem(shipmentTimeKey,JSON.stringify([...times])) }
    catch { console.warn('Не удалось сохранить время заявки') }
  }
}
let historyCarrier = 'ep'
let historyGroups = {ep:[],cdek:[]}
function renderShipmentHistory(records) {
  const times = shipmentTimes()
  const groups = shipmentGroups(records,state.orders)
  for (const carrier of ['ep','cdek']) {
    historyGroups[carrier] = [...groups[carrier].values()]
    for (const item of historyGroups[carrier]) item.at ||= times.get(item.key) || 0
  }
  showShipments()
}

// Empty selection follows the Minsk calendar even when the tab stays open.
const shipmentCalendar = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Minsk'})
let selectedShipmentDay = ''
let visibleParcelIds = []
let lastShipmentToday = ''
function selectShipmentDay(value='') {
  const today = shipmentCalendar.format(Date.now())
  selectedShipmentDay = value==='all' || value<today ? value : ''
  showShipments()
}
function shiftShipmentDay(delta) {
  const date = new Date(document.getElementById('shipmentDate').value+'T00:00:00Z')
  date.setUTCDate(date.getUTCDate()+delta)
  selectShipmentDay(date.toISOString().slice(0,10))
}
function shipmentsForDay(items, day) {
  return items.filter(item=>day==='all' || (item.at && shipmentCalendar.format(item.at)===day))
}
function showShipments(carrier=historyCarrier) {
  historyCarrier = carrier
  const ep = carrier==='ep'
  const today = lastShipmentToday = shipmentCalendar.format(Date.now())
  const day = selectedShipmentDay || today
  const input = document.getElementById('shipmentDate')
  input.max = today
  input.value = day==='all' ? today : day
  document.getElementById('shipmentNext').disabled = input.value===today
  document.getElementById('shipmentToday').setAttribute('aria-pressed',String(day===today))
  document.getElementById('shipmentAll').setAttribute('aria-pressed',String(day==='all'))
  const groups = {ep:shipmentsForDay(historyGroups.ep,day),cdek:shipmentsForDay(historyGroups.cdek,day)}
  const labelDay = day==='all' ? 'Все дни' : day===today ? 'Сегодня' : day.split('-').reverse().join('.')
  document.getElementById('shipmentCount').textContent = labelDay+' · '+(groups.ep.length+groups.cdek.length)
  for (const [id,label,key] of [['historyEp','Европочта','ep'],['historyCdek','СДЭК','cdek']]) {
    const button = document.getElementById(id)
    button.textContent = label+' · '+groups[key].length
    button.setAttribute('aria-pressed',String(carrier===key))
  }
  const direction = document.getElementById('shipmentSort').value==='asc' ? 1 : -1
  const list = groups[carrier].sort((a,b)=>
    Number(!a.at)-Number(!b.at) || direction*(a.at-b.at))
  visibleParcelIds = ep ? list.map(x=>x.parcelId).filter(Boolean) : []
  document.getElementById('historyExport').hidden = !visibleParcelIds.length
  document.getElementById('shipmentHint').textContent = ep
    ? 'По началу оформления или записи ручного трека · Минск'
    : 'По получению номера в CRM · Минск'
  const format = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Minsk',dateStyle:'short',timeStyle:'medium'})
  document.getElementById('shipmentRows').innerHTML = list.map(item=>
    `<div class="shipment-row"><time>${item.at?format.format(item.at):'Без даты'}</time>
      <div><strong>${esc(item.products.join(', '))}</strong><div>${esc([...item.handles].join(', '))}</div></div>
      <div>${item.track ? `<button class="btn" onclick="navigator.clipboard.writeText(this.textContent)">${esc(item.track)}</button>` : '№ '+esc(item.number)+' · ждём трек'}</div></div>`
  ).join('') || (day==='all' ? '<p>Оформленных заявок пока нет</p>' : '<p>За этот день заявок нет. Заявки без даты доступны в разделе «Все дни».</p>')
}

if (typeof localStorage!=='undefined') rememberShipments()

if (typeof document!=='undefined' && document.getElementById?.('shipmentHistory')) {
  const refreshDay = () => {
    if (!document.hidden && shipmentCalendar.format(Date.now())!==lastShipmentToday) showShipments()
  }
  document.addEventListener('visibilitychange',refreshDay)
  document.getElementById('shipmentHistory').addEventListener('toggle',refreshDay)
  setInterval(refreshDay,30000)
}
