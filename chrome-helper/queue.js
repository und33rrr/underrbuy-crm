// Persist operations beside the existing parcel in one atomic storage write.
// No additional recipient directory or persistent extension copy.
const recordsKey='underrbuy.local.shipping.v2'
function parcelsOf(records){
  const parcels=new Map()
  for(const [id,r] of records){
    const p=r.parcel
    if(!p)continue
    if(!p.ids.includes(id)||new Set(p.ids).size!==p.ids.length||
       p.ids.some(i=>JSON.stringify(records.get(i)?.parcel)!==JSON.stringify(p)||records.get(i)?.euTrack!==r.euTrack))
      throw Error('Расходятся записи посылки. Нужна ручная сверка.')
    parcels.set(p.id,p)
  }
  return [...parcels.values()]
}
function saveParcel(records,p,changes,track){
  const next={...p,...changes,updatedAt:Date.now()}
  if(track){
    if(!p.started||!/^BY\d{6,24}$/.test(track)||[...records.values()].some(r=>r.euTrack?.toUpperCase()===track))
      throw Error('Трек уже записан или не подтверждён')
    next.status='created'
    next.matches=[]
  }
  for(const id of p.ids){
    const record=records.get(id)
    if(!record||record.euTrack||record.parcel?.id!==p.id)throw Error('Состав посылки изменился')
    record.parcel=next
    if(track)record.euTrack=track
  }
  return next
}
function schedule(records,kind,ids){
  if(!['calc','history','baseline'].includes(kind))throw Error('Неизвестная операция')
  const batch=crypto.randomUUID()
  const parcels=parcelsOf(records).filter(p=>ids.includes(p.id))
  if(!ids.length||parcels.length!==ids.length)throw Error('Список изменился')
  for(const p of parcels){
    if(!!p.started!==(kind==='history')||['processing','queued','paused','ready','created','submitting'].includes(p.status))
      throw Error('Повторная операция заблокирована')
    if(kind==='calc'&&p.status==='checked')throw Error('Уже проверено')
    const changes={kind,run:batch,status:'queued',op:crypto.randomUUID(),matches:[]}
    if(kind==='baseline'){
      changes.kind='history'
      changes.baseline={at:Date.now(),covered:false,tracks:[]}
    }
    saveParcel(records,p,changes)
  }
}
function complete(records,id,op,result){
  const p=parcelsOf(records).find(x=>x.id===id)
  if(!p||p.status!=='processing'||p.op!==op||p.kind!==result.kind)return false
  if(p.kind==='calc'||result.status==='login'){
    saveParcel(records,p,{status:result.status})
  }else if(!p.started){
    const day=shippingDay({startedAt:p.baseline.at})
    const tracks=result.matches.filter(m=>m.date===day).map(m=>m.track)
    saveParcel(records,p,{status:'draft',baseline:{...p.baseline,covered:result.covered,tracks}})
  }else{
    const used=new Set([...records.values()].map(r=>r.euTrack?.toUpperCase()))
    if(p.baseline)result={...result,matches:result.matches.filter(m=>!p.baseline.tracks.includes(m.track))}
    const matches=result.matches.filter(m=>!used.has(m.track))
    // A name alone is not proof, even for one search result.
    const candidate=uniqueCandidate(parcelsOf(records),p,result)
    const track=used.has(candidate)?null:candidate
    saveParcel(records,p,{matches,status:'unknown',matchedBy:track?(result.confirmedCarrierTrack?'confirmed':'name-date-address'):null},track)
  }
  return true
}
function pauseQueue(records,action){
  for(const p of parcelsOf(records)){
    if(action==='resume'&&['paused','login'].includes(p.status))saveParcel(records,p,{status:'queued'})
    if(action==='pause'&&p.status==='queued')saveParcel(records,p,{status:'paused'})
    if(action==='cancel'&&['queued','paused','login'].includes(p.status))
      saveParcel(records,p,{status:p.started?'unknown':'draft',op:null})
  }
}
