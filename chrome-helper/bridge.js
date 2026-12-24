const panel=document.createElement('section')
panel.className='card'
document.getElementById('parcels').before(panel)
const read=()=>new Map(JSON.parse(localStorage.getItem(recordsKey)||'[]'))
function edit(fn){
  return navigator.locks.request(recordsKey,()=>{
    const records=read()
    const value=fn(records)
    const json=JSON.stringify([...records])
    if(json!==(localStorage.getItem(recordsKey)||'[]')){
      localStorage.setItem(recordsKey,json)
      window.dispatchEvent(new Event('underrbuy-refresh'))
    }
    return value
  })
}
const labels={ready:'Ожидает оформления',submitting:'Открыта Европочта',payer:'Проверьте оплату доставки — получатель недоступен',queued:'В очереди',processing:'Проверяется',paused:'Пауза',checked:'Калькулятор проверен',failed:'Ошибка проверки',login:'Войдите в Европочту',unknown:'Нужна сверка',created:'Оформлено',draft:'Черновик'}
let rendered=null
function render(force=false){
  const snapshot=localStorage.getItem(recordsKey)||'[]'
  // Preserve the pressed button across focus/pageshow and lock handoffs.
  if(!force&&rendered===snapshot)return
  const records=new Map(JSON.parse(snapshot))
  const all=parcelsOf(records)
  rendered=snapshot
  panel.replaceChildren()
  function line(text){
    const div=document.createElement('div')
    div.textContent=text
    panel.append(div)
  }
  function button(text,fn){
    const b=document.createElement('button')
    b.className='btn'
    b.textContent=text
    b.onclick=async e=>{
      if(!e.isTrusted)return
      b.disabled=true
      try{await fn();render(true);pump()}catch(err){alert(err.message);render(true)}
    }
    panel.append(b)
  }
  line('Европочта · помощник подключён · 1.0 · отправку подтверждаете на сайте Европочты')
  const open=all.filter(p=>!records.get(p.ids[0]).euTrack)
  if(open.some(p=>p.status==='login'))line('Войдите на evropochta.by и нажмите «Продолжить».')
  const available=open.filter(p=>!['queued','processing','paused','login','ready','submitting','created'].includes(p.status))
  const drafts=available.filter(p=>!p.started)
  if(drafts.length&&!open.some(p=>['ready','submitting'].includes(p.status))){
    button('Начать оформление · '+drafts.length,async()=>{
      if(!confirm('Открыть по очереди бланки Европочты из №554? Сверьте отделения. Отправку подтверждаете на каждом бланке.\n'+drafts.map(p=>p.products.join(', ')+' — '+p.name+' '+p.phone+' → №'+p.office+' '+p.address+' · '+(p.due?(p.due/100).toFixed(2)+' BYN':'без наложенного')).join('\n')))return
      if(drafts.some(p=>JSON.stringify(read().get(p.ids[0])?.parcel)!==JSON.stringify(p)))throw Error('Список изменился')
      window.dispatchEvent(new CustomEvent('underrbuy-launch',{detail:JSON.stringify(drafts.map(p=>p.id))}))
    })
  }
  if(open.some(p=>['ready','submitting'].includes(p.status))){
    button('Остановить оформление и сверить',()=>edit(r=>{
      for(const p of parcelsOf(r))if(['ready','submitting'].includes(p.status))
        saveParcel(r,p,{status:p.started?'unknown':'draft',dispatch:null})
    }))
  }
  for(const kind of ['calc','baseline','history']){
    const list=available.filter(p=>kind==='calc'?!p.started&&p.status!=='checked':kind==='baseline'?!p.started:p.started)
    if(!list.length)continue
    const title=kind==='calc'?'Проверить калькуляторы':kind==='baseline'?'Сверить историю до оформления':'Найти треки в истории'
    button(title+' · '+list.length,async()=>{
      if(!confirm(title+'? Все показанные ниже позиции этой группы. Заявки не создаются.\n'+list.map(p=>p.products.join(', ')+' → №'+p.office+' · '+(p.due/100).toFixed(2)+' BYN').join('\n')))return
      await edit(r=>{
        if(list.some(p=>JSON.stringify(r.get(p.ids[0])?.parcel)!==JSON.stringify(p)))throw Error('Обновите список')
        schedule(r,kind,list.map(p=>p.id))
      })
    })
  }
  for(const [key,text] of Object.entries({pause:'Пауза проверок',resume:'Продолжить проверки',cancel:'Снять ожидающие проверки'})){
    button(text,()=>edit(r=>pauseQueue(r,key)))
  }
  const counts={}
  for(const p of all){
    const status=records.get(p.ids[0]).euTrack?'created':p.status||(p.started?'unknown':'draft')
    counts[status]=(counts[status]||0)+1
  }
  line('Всего '+all.length+' · '+Object.entries(counts).map(([k,n])=>labels[k]+' '+n).join(' · '))
  for(const p of open){
    line(p.products.join(', ')+' · '+(shippingDay(p)||'Дата не указана')+' · ОПС №'+p.office+' · '+(labels[p.status]||(p.started?'Нужна сверка':'Черновик')))
    if(!p.started&&p.baseline)line(p.baseline.covered?'История проверена. Прежних номеров за день: '+p.baseline.tracks.length:'История неполная. Нужна ручная сверка.')
    if(p.status!=='unknown')continue
    if(p.started)button('Вернуть в черновики · '+p.products.join(', '),async()=>{
      if(!confirm('Сначала закройте бланк и проверьте историю Европочты. Если заявка есть, внесите трек. Вы точно проверили, что заявки НЕТ?'))return
      await edit(r=>{
        const current=parcelsOf(r).find(x=>x.id===p.id)
        if(JSON.stringify(current)!==JSON.stringify(p))throw Error('Состояние изменилось')
        const id=crypto.randomUUID()
        for(const key of current.ids)r.get(key).parcel={...current,id,status:'draft',started:false,startedAt:null,baseline:null,matches:[],op:null,dispatch:null}
      })
    })
    if(!p.matches?.length)line('Подходящего трека нет. Сверьте историю вручную.')
    else line('Проверьте получателя, дату и адрес. Автоматическая привязка невозможна.')
    for(const m of p.matches||[]){
      button(m.date+' · '+m.track+(m.destination==='same'?' · адрес совпал':m.destination==='different'?' · другой адрес':' · адрес не проверен'),async()=>{
        if(!confirm('Сверили в истории получателя, дату, ОПС №'+p.office+' и сумму '+(p.due/100).toFixed(2)+' BYN? Записать '+m.track+' для '+p.products.join(', ')+'?'))return
        await edit(r=>{
          const fresh=parcelsOf(r).find(x=>x.id===p.id)
          if(fresh?.status!=='unknown'||fresh.op!==p.op||!fresh.matches.some(x=>x.track===m.track))throw Error('Повторите сверку')
          saveParcel(r,fresh,{},m.track)
        })
      })
    }
  }
}
let running=false
const waiting=new Map()
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||m.action!=='queueDone'||m.version!==1)return
  const w=waiting.get(m.op)
  if(w?.id===m.id){w.resolve(m.result);reply(true)}
})
async function run(p){
  const {kind,id,op,name,office,address,due}=p
  const job=kind==='history'?{kind,id,op,name,address:address||'',day:p.started?shippingDay(p):shippingDay({startedAt:p.baseline.at})}:{kind,id,op,office,address,due}
  let timer
  try{
    const done=new Promise(resolve=>{
      waiting.set(op,{id,resolve})
      timer=setTimeout(()=>resolve(null),65000)
    })
    if(await chrome.runtime.sendMessage({action:'queueStart',version:1,job})){
      const result=await done
      if(result?.kind==='history'&&result.matches){
        const track=await chrome.runtime.sendMessage({action:'confirmedLookup',version:1,id})
        if(track)result.confirmedCarrierTrack=track
      }
      return result
    }
  }catch{}finally{clearTimeout(timer);waiting.delete(op)}
  return null
}
async function pump(){
  if(running)return
  running=true
  try{
    await navigator.locks.request(recordsKey+'.runner',{ifAvailable:true},async lock=>{
      if(!lock){render();return}
      while(true){
        const p=await edit(r=>{
          const list=parcelsOf(r)
          const lost=list.filter(x=>x.status==='processing')
          if(lost.length){
            for(const x of lost)saveParcel(r,x,{status:x.started?'unknown':'failed'})
            pauseQueue(r,'pause')
            return
          }
          if(list.some(x=>x.status==='login'))return
          const next=list.find(x=>x.status==='queued')
          if(next)return saveParcel(r,next,{status:'processing'})
        })
        render()
        if(!p)return
        const result=await run(p)
        await edit(r=>{
          if(!result){
            const fresh=parcelsOf(r).find(x=>x.id===p.id)
            if(fresh?.op===p.op&&fresh.status==='processing')saveParcel(r,fresh,{status:p.started?'unknown':'failed'})
            pauseQueue(r,'pause')
          }else{
            complete(r,p.id,p.op,result)
            if(result.status==='login')pauseQueue(r,'pause')
          }
        })
      }
    })
  }catch(e){rendered=null;panel.textContent='Очередь остановлена. '+e.message}
  finally{running=false}
}
window.addEventListener('storage',e=>{if(e.key===recordsKey){render();pump()}})
window.addEventListener('underrbuy-change',()=>{render();pump()})
window.addEventListener('focus',pump)
window.addEventListener('pageshow',pump)
setInterval(()=>{
  if(!running&&[...read().values()].some(r=>['processing','queued'].includes(r.parcel?.status)))pump()
},5000)
pump()

async function dispatchNext(run){
  const next=await edit(r=>{
    const list=parcelsOf(r)
    if(list.some(x=>x.status==='submitting'))return
    const p=list.find(x=>x.dispatch===run&&x.status==='ready'&&!x.started)
    if(p)return saveParcel(r,p,{started:true,startedAt:Date.now(),status:'submitting'})
  })
  if(!next)return
  const {name,phone,address,office,due,id,dispatch}=next
  const ok=await chrome.runtime.sendMessage({action:'dispatch',data:{name,phone,address,office,due,id,dispatch}}).catch(()=>false)
  if(!ok)alert('Вкладка не открылась. Остановите оформление и сверьте историю.')
}
window.addEventListener('underrbuy-ready',e=>dispatchNext(e.detail))
async function receipts(){
  for(const p of parcelsOf(read()).filter(x=>x.started&&['submitting','unknown'].includes(x.status))){
    const track=await chrome.runtime.sendMessage({action:'confirmedLookup',version:1,id:p.id})
    if(!track)continue
    const run=await edit(r=>{
      const fresh=parcelsOf(r).find(x=>x.id===p.id)
      if(!fresh||!['submitting','unknown'].includes(fresh.status))return
      saveParcel(r,fresh,{matchedBy:'receipt'},track)
      return fresh.status==='submitting'?fresh.dispatch:null
    })
    if(run)await dispatchNext(run)
  }
}
chrome.runtime.onMessage.addListener((m,s)=>{
  if(s.id===chrome.runtime.id&&m.action==='receipt')receipts()
})
window.addEventListener('focus',receipts)
receipts()

// One active CDEK form per profile. Never submit the carrier's form.
const senderChoice=document.createElement('select')
senderChoice.className='select'
senderChoice.setAttribute('aria-label','Отправитель СДЭК')
const senderLabel=document.createElement('label')
senderLabel.textContent='Отправитель СДЭК · для следующей посылки '
senderLabel.append(senderChoice)
const review=document.getElementById('cdekReview')
if(review){
  review.before(senderLabel)
  const showSender=()=>{senderLabel.hidden=!review.querySelector('button[data-cdek-inputs]')}
  new MutationObserver(showSender).observe(review,{childList:true})
  showSender()
  chrome.runtime.sendMessage({action:'cdekSender'}).then(label=>{
    if(label)senderChoice.add(new Option(label,'saved'))
    senderChoice.add(new Option('Из личного кабинета','profile'))
    senderChoice.selectedIndex=0
  })
}
document.documentElement.dataset.cdekHelper='3'
document.documentElement.dataset.cdekResume='1'
document.documentElement.dataset.cdekCustoms='1'
window.dispatchEvent(new Event('cdek-connected'))
document.addEventListener('click',async e=>{
  const button=e.target.closest?.('#cdekReview button[data-cdek-inputs]')
  if(!button||!e.isTrusted||button.disabled)return
  try{
    const g=JSON.parse(button.dataset.cdekPreview)
    if(!g.point||!g.box)throw Error('Обновите CRM и выберите коробку и пункт СДЭК')
    const mode=senderChoice.value
    if(!mode)throw Error('Дождитесь загрузки отправителя')
    const resume=button.dataset.cdekResume
    if(g.missingGoods){
      if(!button.dataset.customs)throw Error('Обновите CRM и проверьте состав для таможни')
      const {goods,unit}=JSON.parse(button.dataset.customs)
      Object.assign(g,{goods,unit,missingGoods:false})
      delete g.unlisted
    }
    if(!g.goods?.length)throw Error('Нет товаров для таможни')
    const currency=g.unit||'BYN'
    const total=g.goods.reduce((sum,x)=>sum+x.count*Math.round(x.price*100),0)/100
    const details=g.goods.map(x=>x.name+' · '+x.count+' шт. по '+x.weight+' кг и '+x.price+' '+currency).join('\n')
    const declaration='\nПодтверждаете фактический состав, вес и стоимость?\n'+details+'\nИтого · '+total.toFixed(2)+' '+currency+'\n'
    if(!confirm((resume?'Продолжайте только если ещё не нажимали «Оформить заказ».\n':'')+'Отправитель · '+senderChoice.selectedOptions[0].text+'\nСДЭК · MIN42 → '+g.address+' · '+g.name+' '+g.phone+'\n'+g.point.label+' · коробка '+g.box+' · Стандарт · платит получатель (+20%).'+declaration+'Открыть форму?'))return
    const id=resume||crypto.randomUUID()
    await edit(records=>{
      if(resume){
        if(g.id!==resume||g.track||g.number||!g.ids.length||g.ids.some(k=>JSON.stringify(records.get(k)?.cdekJob)!==button.dataset.cdekPreview))throw Error('Обновите список СДЭК')
        for(const k of g.ids)records.get(k).cdekJob={...g,id}
        return
      }
      if([...records.values()].some(r=>r.cdekJob&&!r.cdekJob.track))throw Error('Сначала сверьте открытую отправку СДЭК')
      if(JSON.stringify(g.ids.map(k=>[records.get(k)?.cdekText,records.get(k)?.cdekOptions]))!==button.dataset.cdekInputs)throw Error('Данные изменились, обновите страницу')
      for(const key of g.ids){
        const r=records.get(key)
        if(!r?.cdekText||r.parcel||r.euTrack||r.cdekJob)throw Error('Обновите список')
        r.cdekJob={...g,id}
      }
    })
    if(!await chrome.runtime.sendMessage({action:'cdekOpen',id,data:g,mode,resume:!!resume}))throw Error('Проверьте расширение и историю СДЭК.')
    senderChoice.selectedIndex=0
  }catch(err){alert(err.message)}
})
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||m.action!=='cdekResult'||!/^\d{8,20}$/.test(m.number))return
  edit(records=>{
    let saved=false
    const duplicate=[...records.values()].some(r=>r.cdekJob?.id!==m.id&&r.cdekJob?.track===m.track)
    for(const r of records.values()){
      const job=r.cdekJob
      if(job?.id!==m.id||job.track||job.number&&job.number!==m.number)continue
      job.number=m.number
      if(!duplicate&&/^\d{8,20}$/.test(m.track))job.track=m.track
      saved=!m.track||job.track===m.track
    }
    return saved
  }).then(reply,()=>reply(false))
  return true
})
const pointQueries=new Map()
window.addEventListener('cdek-search',async e=>{
  const {id,token,query}=JSON.parse(e.detail)
  if(!['orderCdek','editOrderCdek'].includes(id)||pointQueries.size>3)return
  const finish=(points=[],error='')=>{
    if(!pointQueries.delete(token))return
    window.dispatchEvent(new CustomEvent('cdek-found',{detail:JSON.stringify({id,token,points,error})}))
  }
  pointQueries.set(token,finish)
  setTimeout(()=>finish([],'Нет ответа. Войдите в СДЭК и повторите поиск.'),35000)
  try{
    if(!await chrome.runtime.sendMessage({action:'cdekSearch',query,token}))finish([],'Проверьте адрес')
  }catch{finish([],'Обновите помощник')}
})
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id===chrome.runtime.id&&m.action==='cdekPoints'){
    pointQueries.get(m.token)?.(m.points,m.error)
    reply(true)
  }
})
