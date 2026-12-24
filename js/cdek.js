// CDEK recipient data stays in the same private profile store as Europost.
function parseCdek(text,lookup=false){
  const lines=text.split(/[\n•;]+/).map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean)
  const result={}
  function put(k,v){
    if(!v||result[k])throw Error('Проверьте повторяющиеся или пустые поля СДЭК')
    result[k]=v
  }
  for(const line of lines){
    const tag=line.match(/^(страна|город|код пвз|адрес(?: пвз)?|пвз)(?: сдэк)?\s*[:—-]\s*(.+)$/i)
    if(tag){
      const label=tag[1].toLowerCase()
      put(({страна:'country',город:'city','код пвз':'code'})[label]||'address',tag[2])
      continue
    }
    const value=line.replace(/^(?:фио(?: полностью)?|номер телефона|телефон|тел\.?)\s*[:—-]?\s*/i,'')
    const phone=value.replace(/[\s().\p{Pd}]/gu,'')
    if(/^\+?[0-9]+$/.test(phone)){
      if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Укажите телефон с + и кодом страны')
      put('phone',phone)
    }else if(personPattern.test(value)&&!/\d/.test(value))put('name',value)
    else put('address',value)
  }
  if((!lookup&&(!result.name||!result.phone))||!result.address||!/\p{L}/u.test(result.address)||!/\d/.test(result.address))
    throw Error('Укажите ФИО, международный телефон и адрес ПВЗ с номером дома отдельными строками')
  return result
}
function cdekSummary(d){
  return [d.name,d.phone,d.country,d.city,d.address,d.code].filter(Boolean).join(' · ')
}
function previewCdek(el){
  const out=document.getElementById(el.id+'Preview')
  try{out.textContent=el.value.trim()?cdekSummary(parseCdek(el.value)):''}
  catch(e){out.textContent=e.message}
}
function cdekGroups(rows){
  const groups=new Map(), destinations=new Map(), seen=new Set()
  for(const o of rows){
    if(seen.has(o.id)||o.cdekJob||o.parcel||o.euTrack||['completed','sent_to_client'].includes(o.status))throw Error('Повтор или уже отправлено — '+o.product)
    seen.add(o.id)
    let d
    try{d=parseCdek(o.cdekText||'')}catch(e){throw Error(o.product+' — '+e.message)}
    const key=cdekSummary(d).toLowerCase()
    if(destinations.has(d.phone)&&destinations.get(d.phone)!==key)throw Error('Расходятся данные СДЭК — '+o.product)
    destinations.set(d.phone,key)
    const p=groups.get(key)||{...d,ids:[],products:[],balances:{}}
    if(!['BYN','RUB'].includes(o.currency)||!(o.clientPrice>0))throw Error('Проверьте цену и валюту — '+o.product)
    const opts=o.cdekOptions||{}
    if(!opts.point||!opts.box)p.incomplete=true
    if(opts.point){
      if(d.code&&d.code.toUpperCase()!==opts.point.code)throw Error('Код ПВЗ клиента не совпадает с выбранным пунктом')
      if(p.point&&p.point.code!==opts.point.code)throw Error('Для одного получателя выбраны разные ПВЗ')
      p.point=opts.point
      p.code=opts.point.code
    }
    if(opts.box){
      if(p.box&&p.box!==opts.box)throw Error('Выберите один размер коробки для объединённой посылки')
      p.box=opts.box
    }
    if(opts.goods?.trim()){
      if(p.unit&&p.unit!==(opts.unit||'BYN'))throw Error('Укажите одну валюту товаров для всей посылки')
      p.unit=opts.unit||'BYN'
    }
    p.goods=(p.goods||[]).concat(parseGoods(opts.goods,opts.rate))
    if(!opts.goods?.trim()){
      p.missingGoods=true
      ;(p.unlisted||=[]).push(o.product)
      if(!p.unit&&opts.unit)p.unit=opts.unit
    }
    p.ids.push(o.id)
    p.products.push(o.product)
    p.balances[o.currency]=(p.balances[o.currency]||0)+Math.max(0,cents(o.clientPrice)-cents(o.prepayment))
    if(p.goods.reduce((s,x)=>s+Math.round(x.weight*1000)*x.count,0)>boxWeights[p.box]*1000)throw Error('Вес товаров превышает лимит коробки')
    groups.set(key,p)
  }
  return [...groups.values()]
}
function draftLines(products,unit){
  return products.flatMap(s=>s.split(/\s*(?:\+|;|\n)\s*/)).filter(Boolean).map(s=>{
    const category=/казак|ботин|кроссов|туфл|сапог|обув|кед[ыа]|лофер/i.test(s)?'Обувь':/худи|hoodie/i.test(s)?'Худи':/куртк/i.test(s)?'Куртка':/футболк/i.test(s)?'Футболка':s.trim()
    return category+' | 1 | 0,5 | '+(unit==='RUB'?'5000':'')
  })
}
const customsEdits=new Map()
function customsPreview(card,group,button){
  if(document.documentElement.dataset.cdekCustoms!=='1'){
    button.disabled=true
    card.append(' Обновите помощник до 1.5.0 и перезагрузите CRM.')
    return
  }
  if(!group.missingGoods)return
  const label=document.createElement('label')
  label.textContent='Проверьте состав · название | штук | кг за штуку | цена за штуку'
  const unit=document.createElement('select')
  unit.className='select'
  unit.add(new Option('₽ · RUB','RUB'))
  unit.add(new Option('Br · BYN','BYN'))
  unit.value=group.unit||'RUB'
  const input=document.createElement('textarea')
  input.className='input'
  input.style.height='96px'
  input.setAttribute('aria-label','Состав посылки СДЭК')
  const known=(group.goods||[]).map(x=>[x.name,x.count,x.weight,x.price].join(' | '))
  input.value=[...known,...draftLines(group.unlisted||(known.length?['']:group.products),unit.value)].join('\n')
  const hint=document.createElement('div')
  hint.setAttribute('aria-live','polite')
  if(!group.unlisted&&known.length)input.value+='\n | 1 |  | '
  const key=JSON.stringify([group.ids,group.products,group.box,group.goods,group.unit,group.id])
  const prior=customsEdits.get(key)
  if(prior){unit.value=prior.unit;input.value=prior.text}
  const refresh=()=>{
    customsEdits.set(key,{text:input.value,unit:unit.value})
    try{
      if(!input.value.trim())throw Error('Укажите все товары посылки.')
      const goods=parseGoods(input.value, '')
      if(goods.reduce((sum,g)=>sum+Math.round(g.weight*1000)*g.count,0)>boxWeights[group.box]*1000)throw Error('Вес превышает лимит выбранной коробки')
      const total=goodsTotal(goods)
      if(unit.value==='RUB'&&(!Number.isInteger(+total)||+total<999||+total>50000000))throw Error('Проверьте ценность в целых рублях · 999–50 000 000 ₽')
      hint.textContent='Шаблон · проверьте каждую позицию. Ценность всей посылки · '+total+' '+unit.value
      button.dataset.customs=JSON.stringify({goods,unit:unit.value})
      button.disabled=false
    }catch(e){hint.textContent=e.message;delete button.dataset.customs;button.disabled=true}
  }
  unit.onchange=()=>{input.value=input.value.split('\n').map(l=>l.split('|').slice(0,3).join('|')+' | ').join('\n');refresh()}
  input.oninput=refresh
  label.append(unit,input,hint)
  button.before(label)
  refresh()
}
function renderCdek(filtered){
  const area=document.getElementById('cdekReview')
  const rows=filtered.filter(o=>cdekChosen.has(o.id))
  area.replaceChildren()
  const records=readPost()
  const pendingJobs=new Map()
  for(const r of records.values())if(r.cdekJob&&!r.cdekJob.track)pendingJobs.set(r.cdekJob.id,r.cdekJob)
  for(const job of pendingJobs.values()){
    const card=document.createElement('div')
    card.className='card'
    card.textContent='СДЭК · '+job.products.join(', ')+' · '+(job.number?'Сверьте заказ №'+job.number:'Сверьте историю перед повтором')
    if(job.point&&job.box&&!job.number&&document.documentElement.dataset.cdekResume==='1'){
      card.append(document.createElement('br'),job.point.label+' · коробка '+job.box+' · '+(job.missingGoods?'проверьте состав ниже':goodsTotal(job.goods)+' '+(job.unit||'BYN')))
      const resume=cdekButton(card,'Продолжить заполнение СДЭК',()=>{})
      resume.dataset.cdekInputs=''
      resume.dataset.cdekResume=job.id
      resume.dataset.cdekPreview=JSON.stringify(job)
      customsPreview(card,job,resume)
    }
    cdekButton(card,'Подтвердить трек',()=>finishCdek(job))
    cdekButton(card,'Заявки нет',()=>finishCdek(job,true))
    area.append(card)
  }
  if(!rows.length)return
  try{
    const groups=cdekGroups(rows.map(o=>({...o,...records.get(o.id)})))
    for(const g of groups){
      const card=document.createElement('div')
      card.className='card'
      card.style.whiteSpace='pre-line'
      const balance=Object.entries(g.balances).map(([k,v])=>(v/100).toFixed(2)+' '+k).join(' + ')
      card.textContent='СДЭК · Предпросмотр · '+g.products.join(', ')+'\n'+cdekSummary(g)+'\nОстаток по заказам · '+balance+' · MIN42 · Стандарт · оплачивает получатель (+20%) · '+(g.box||'выберите коробку')+'\n'+(g.point?.label||'Проверьте ПВЗ в карточке')+'\n' +(g.missingGoods?'Заполните или подтвердите данные для таможни':'Сумма вложений · '+goodsTotal(g.goods)+' '+(g.unit||'BYN'))
      if(g.incomplete)card.append(' · Откройте «Редактировать», подтвердите ПВЗ и коробку для каждого товара.')
      if(!pendingJobs.size&&!g.incomplete){
        const button=cdekButton(card,'Открыть СДЭК · Минск MIN42',()=>{})
        button.dataset.cdekInputs=JSON.stringify(g.ids.map(id=>[records.get(id).cdekText,records.get(id).cdekOptions]))
        button.dataset.cdekPreview=JSON.stringify(g)
        button.disabled=document.documentElement.dataset.cdekHelper!=='3'||document.documentElement.dataset.cdekResume!=='1'
        customsPreview(card,g,button)
      }
      area.append(card)
    }
  }catch(e){area.textContent=e.message}
}
function cdekButton(card,label,fn){
  const b=document.createElement('button')
  b.type='button'
  b.className='btn'
  b.textContent=label
  b.onclick=fn
  card.append(document.createElement('br'),b)
  return b
}
async function finishCdek(job,reset=false){
  let track
  if(reset){
    if(!confirm('Закрыли бланк и проверили в истории СДЭК, что заказ не создан?'))return
  }else{
    track=prompt('Сверьте получателя и накладную в СДЭК. Введите проверенный трек.','')?.trim()
    if(!track)return
    if(!/^\d{8,20}$/.test(track))return alert('Проверьте номер накладной')
  }
  try{
    await navigator.locks.request(postKey,()=>{
      const records=readPost()
      if(track&&[...records.values()].some(r=>r.cdekJob?.track===track))throw Error('Трек уже записан')
      for(const id of job.ids){
        const r=records.get(id)
        if(JSON.stringify(r?.cdekJob)!==JSON.stringify(job))throw Error('Обновите список СДЭК')
        if(reset)delete r.cdekJob
        else r.cdekJob={...job,track}
      }
      writePost(records)
      renderOrders()
    })
  }catch(e){alert(e.message)}
}
window.addEventListener('cdek-connected',()=>renderOrders())

const boxWeights={XS:0.5,S:2,M:5,L:12,XL:18,XXL:35}
function pointQuery(text){
  const {country,city,address}=parseCdek(text,true)
  const query=[country,city,address].filter(Boolean).join(', ')
  if(/\+\d|@|(?:\d[ ().-]*){9}/.test(query))throw Error('Укажите телефон и адрес отдельными строками')
  return query
}
function cdekControls(prefix){
  const field=document.getElementById(prefix)
  field.insertAdjacentHTML('afterend',
    '<button type="button" class="btn" data-cdek-search="'+prefix+'">Обновить список ПВЗ</button>'+
    '<div aria-live="polite" id="'+prefix+'Options"></div>'+
    '<label>Коробка СДЭК<select class="select" id="'+prefix+'Box"><option value="">Выберите размер</option>'+
    Object.entries(boxWeights).map(([size,max],i)=>'<option value="'+size+'">'+size+' · '+['17×12×9','23×19×10','33×25×15','31×25×38','60×35×30','80×40×40'][i]+' см · до '+max+' кг</option>').join('')+'</select></label>'+
    '<div id="'+prefix+'Declared" aria-live="polite"></div>'+
    '<details><summary>Товары для таможни</summary>По строке на товар · название | штук | кг за штуку | цена за штуку'+
    '<label><select class="select" id="'+prefix+'Unit"><option value="RUB">₽ · Россия</option><option value="BYN">Br · Беларусь</option></select>Только для пересчёта цен из RUB в Br укажите курс за 100 ₽<input class="input" inputmode="decimal" id="'+prefix+'Rate"></label>'+
    '<textarea class="input" rows="3" style="height:90px" id="'+prefix+'Goods" placeholder="Куртка | 1 | 1 | 200"></textarea>'+
    '<button type="button" class="btn" id="'+prefix+'Suggest">Предложить названия</button><small id="'+prefix+'Total"></small></details>')
  const out=document.getElementById(prefix+'Options')
  const search=document.querySelector('[data-cdek-search="'+prefix+'"]')
  field.addEventListener('input',()=>{
    clearTimeout(field.lookupTimer)
    let query=''
    try{query=pointQuery(field.value)}catch{}
    if(query&&query===out.dataset.query)return
    delete field.dataset.point
    out.replaceChildren()
    delete out.dataset.token
    delete out.dataset.query
    if(query)field.lookupTimer=setTimeout(()=>search.click(),850)
  })
  search.addEventListener('click',()=>clearTimeout(field.lookupTimer))
  const box=document.getElementById(prefix+'Box'),unit=document.getElementById(prefix+'Unit')
  const goods=document.getElementById(prefix+'Goods')
  const rate=document.getElementById(prefix+'Rate')
  unit.onchange=box.onchange=rate.oninput=goods.oninput=()=>{
    rate.disabled=unit.value==='RUB'
    document.getElementById(prefix+'Declared').textContent=box.value?'Ценность в ₽ рассчитывается по сумме товаров. Размер коробки выбираете вы.':''

    const hint=document.getElementById(prefix+'Total')
    try{hint.textContent=goods.value.trim()?'Общая ценность · '+goodsTotal(parseGoods(goods.value,rate.disabled?'':rate.value))+(rate.disabled?' ₽':' Br'):''}
    catch(e){hint.textContent=e.message}
  }
  document.getElementById(prefix+'Suggest').onclick=()=>{
    if(goods.value.trim())return
    const get=k=>document.getElementById(prefix.replace('Cdek',k)).value
    const items=get('Product').split(/\s*\+\s*/).filter(Boolean)
    const price=get('ClientPrice'),currency=get('Currency')
    if(currency==='BYN'&&rate.disabled)return alert('Укажите фактическую цену в ₽ вручную или выберите Br.')
    if(currency==='RUB'&&!rate.disabled&&!rate.value)return alert('Укажите курс за 100 ₽ или заполните позиции вручную в Br.')
    if(currency==='BYN'&&!rate.disabled&&rate.value)return alert('Для цены заказа в Br очистите курс.')
    const actual=items.length===1&&Number(price)>0&&confirm('Фактическая стоимость товара '+price+' '+currency+'?')
    goods.value=items.map(s=>{
      const name=/казак|ботин|кроссов|туфл|сапог/i.test(s)?'Обувь':/куртк/i.test(s)?'Куртка':s.trim()
      return name+' | 1 |  | '+(actual?price:'')
    }).join('\n')
    goods.oninput()
  }
}
function parseGoods(text,rate=''){
  if(!text?.trim())return []
  if(rate&&(!/^\d+([.,]\d{1,6})?$/.test(rate)||!(Number(rate.replace(',','.'))>0)))throw Error('Проверьте курс за 100 ₽')
  return text.trim().split(/\r?\n/).map(line=>{
    const f=line.split('|').map(v=>v.trim())
    const [name,n,w,p]=f
    if(f.length!==4||!name||!/^[1-9]\d{0,3}$/.test(n)||!/^\d+([.,]\d{1,3})?$/.test(w)||!/^\d+([.,]\d{1,2})?$/.test(p))throw Error('Проверьте название, количество, фактический вес и стоимость каждого товара')
    const weight=Number(w.replace(',','.')),amount=Number(p.replace(',','.'))
    const price=rate?Math.round(amount*Number(rate.replace(',','.')))/100:amount
    if(!(weight>0&&weight<=35&&price>0&&price<1e8))throw Error('Проверьте вес и стоимость')
    return {name,count:Number(n),weight,price}
  })
}
function goodsTotal(goods){return (goods.reduce((s,x)=>s+cents(x.price)*x.count,0)/100).toFixed(2)}
function readCdekOptions(prefix){
  const field=document.getElementById(prefix)
  const unit=document.getElementById(prefix+'Unit').value
  return {unit,rate:unit==='RUB'?'':document.getElementById(prefix+'Rate').value.trim(),point:JSON.parse(field.dataset.point||'null'),box:document.getElementById(prefix+'Box').value,goods:document.getElementById(prefix+'Goods').value}
}
function restoreCdekOptions(prefix,options={}){
  const field=document.getElementById(prefix)
  delete field.dataset.point
  clearTimeout(field.lookupTimer)
  delete document.getElementById(prefix+'Options').dataset.query
  document.getElementById(prefix+'Unit').value=options.unit||(options.goods?'BYN':'RUB')
  delete document.getElementById(prefix+'Options').dataset.token
  if(options.point)field.dataset.point=JSON.stringify(options.point)
  document.getElementById(prefix+'Box').value=options.box||''
  const goods=document.getElementById(prefix+'Goods')
  document.getElementById(prefix+'Rate').value=options.rate||''
  goods.value=options.goods||''
  goods.oninput()
  document.getElementById(prefix+'Options').textContent=options.point?.label||''
}
if(typeof document!=='undefined'){
  for(const id of ['orderCdek','editOrderCdek'])cdekControls(id)
  document.addEventListener('click',e=>{
    const id=e.target.dataset.cdekSearch
    if(!id)return
    const field=document.getElementById(id),out=document.getElementById(id+'Options')
    try{
      const query=pointQuery(field.value)
      if(document.documentElement.dataset.cdekHelper!=='3')throw Error('Перезагрузите расширение версии 1.3.0')
      out.dataset.query=query
      const token=crypto.randomUUID()
      out.dataset.token=token
      delete field.dataset.point
      out.textContent='Ищу пункты СДЭК…'
      window.dispatchEvent(new CustomEvent('cdek-search',{detail:JSON.stringify({id,token,query})}))
    }catch(err){out.textContent=err.message}
  })
  window.addEventListener('cdek-found',e=>{
    const {id,token,points,error}=JSON.parse(e.detail)
    const field=document.getElementById(id),out=document.getElementById(id+'Options')
    if(!out||out.dataset.token!==token)return
    delete out.dataset.token
    const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9/-]/g,'')
    const p=points?.[0]
    if(!error&&points?.length===1&&[p.city+', '+p.street,'Россия, '+p.city+', '+p.street,'Беларусь, '+p.city+', '+p.street].some(a=>norm(a)===norm(out.dataset.query))){
      field.dataset.point=JSON.stringify(p)
      out.textContent='Выбран · '+p.label
      return
    }
    out.textContent=error||'Выберите ПВЗ по адресу клиента'
    for(const point of points||[])cdekButton(out,point.label,()=>{
      field.dataset.point=JSON.stringify(point)
      out.textContent='Выбран · '+point.label
    })
  })
}
