// CDEK recipient data stays in the same private profile store as Europost.
function parseCdek(text){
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
  if(!result.name||!result.phone||!result.address||!/\p{L}/u.test(result.address)||!/\d/.test(result.address))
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
    p.ids.push(o.id)
    p.products.push(o.product)
    p.balances[o.currency]=(p.balances[o.currency]||0)+Math.max(0,cents(o.clientPrice)-cents(o.prepayment))
    groups.set(key,p)
  }
  return [...groups.values()]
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
      card.textContent='СДЭК · Предпросмотр · '+g.products.join(', ')+'\n'+cdekSummary(g)+'\nОстаток по заказам · '+balance+' · MIN42 · Стандарт · без выбора коробки и размеров · сверьте цену в СДЭК'
      if(!pendingJobs.size){
        const button=cdekButton(card,'Открыть СДЭК · Минск MIN42',()=>{})
        button.dataset.cdekInputs=JSON.stringify(g.ids.map(id=>records.get(id).cdekText))
        button.dataset.cdekPreview=JSON.stringify(g)
        button.disabled=!document.documentElement.hasAttribute('data-cdek-helper')
        if(button.disabled)card.append(' · Обновите помощник Chrome')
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
