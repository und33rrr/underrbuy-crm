// Use the start of the carrier operation, never the purchase/import date.
function shippingDay(p){
  if(!Number.isSafeInteger(p.startedAt)||p.startedAt<=0||p.startedAt> Date.now())return ''
  return new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Minsk',year:'numeric',month:'2-digit',day:'2-digit'}).format(p.startedAt)
}
function recipientKey(value){
  return (value||'').trim().toLowerCase().replace(/\s+/g,' ')
}
function addressKey(value){
  // Keep the entire destination, including building, unit and street type.
  const key=recipientKey(value).replace(/^республика беларусь[, ]+/,'')
    .replace(/[,.]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/^г(?:ород)? /,'').replace(/ проспект /g,' пр-т ')
    .replace(/ улица /g,' ул ').replace(/ (?:дом|д) (?=\d)/g,' ')
  return /^[а-яёіўa-z]/i.test(key)&&/\s\d/.test(key)&&key.split(' ').length>=3?key:''
}
function uniqueCandidate(parcels,p,result){
  if(p.baseline&&(!p.baseline.covered||p.baseline.at>p.startedAt||
    shippingDay({startedAt:p.baseline.at})!==shippingDay(p)))return null
  const confirmed=result.confirmedCarrierTrack
  if(confirmed)return result.matches.filter(m=>m.track===confirmed).length===1?confirmed:null
  const day=shippingDay(p), address=addressKey(p.address)
  if(!day||!address||!result.covered)return null
  const sameDay=result.matches.filter(m=>m.date===day)
  if(sameDay.some(m=>m.destination==='unknown'))return null
  const exact=sameDay.filter(m=>m.destination==='same')
  if(exact.length!==1)return null
  // Check all parcels, including paused and legacy ones, before claiming the number.
  const collision=parcels.some(other=>{
    if(other.id===p.id||!other.started||other.status==='created'||recipientKey(other.name)!==recipientKey(p.name))return false
    const date=shippingDay(other),dest=addressKey(other.address)
    return (!date||date===day)&&(!dest||dest===address)
  })
  return collision?null:exact[0].track
}
