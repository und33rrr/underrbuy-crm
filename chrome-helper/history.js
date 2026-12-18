// Only inspect links in the visible sent list. Never open edit links.
function sentRows(doc,excluded=[]) {
  const clean=s=>s.replace(/\s+/g,' ').trim()
  const rows=[]
  for(const a of doc.querySelectorAll('a[href]')){
    const track=clean(a.innerText||'').toUpperCase()
    if(!/^BY\d{6,24}$/.test(track)||!a.getClientRects().length)continue
    const li=a.closest('li')
    if(!li||li.querySelectorAll('a[href]').length>8)continue
    const body=clean(li.innerText)
    const status=li.querySelector('img[alt]')?.alt||''
    const date=body.match(/\b\d{2}\.\d{2}\.\d{4}\b/)?.[0]
    if(!date||!status)continue
    if((body.match(/BY\d{6,24}/gi)||[]).length!==1)continue
    if(/отмен|возврат|возвращ/i.test(status)){
      excluded.push(track)
      continue
    }
    if(!/^(заявка создана|готова к выдаче|выдано|вручена|в пути)$/i.test(status.trim()))continue
    rows.push({track,date,status,body})
  }
  return rows
}
function historyName(r){
  return r.body.split(r.date).pop().split(/Республика Беларусь|Редактировать|Удалить|Отменить/i)[0].trim()
}
function matchHistory(rows,p){
  const words=s=>s.toLowerCase().replace(/\s+/g,' ').trim()
  const matches=rows.filter(r=>{
    const recipient=words(historyName(r))
    return recipient===words(p.name)
  })
  const target=addressKey(p.address)
  return matches.map(({track,date,body})=>{
    const location=body.split(/Республика Беларусь[, ]+/i)[1]?.split(/Редактировать|Удалить|Отменить/i)[0]
    const key=addressKey(location)
    const destination=!target||!key?'unknown':target===key?'same':'different'
    return {track,date,destination}
  })
}
if(typeof chrome!=='undefined' && location.pathname==='/history/'){
  ;(async()=>{
    const send=(action,data)=>chrome.runtime.sendMessage({action,version:1,...data})
    const job=await send('historyRead')
    if(!job){
      const check=document.createElement('button')
      check.type='button'
      check.style='position:fixed;bottom:12px;left:12px;z-index:2147483647;padding:12px;background:white;color:#222;border:1px solid #ccc'
      check.textContent='UNDERRBUY · Проверить чтение треков'
      check.onclick=()=>{
        const links=[...document.querySelectorAll('a')].filter(a=>/^BY\d/i.test(a.innerText.trim())&&a.getClientRects().length)
        const excluded=[]
        const rows=sentRows(document,excluded)
        const names=rows.filter(r=>{
          const name=historyName(r)
          return /^[\p{L}’-]+(?: [\p{L}’-]+){1,2}$/u.test(name)&&matchHistory(rows,{name}).some(m=>m.track===r.track)
        })
        const read=new Set([...rows.map(r=>r.track),...excluded])
        const verified=links.filter(a=>read.has(a.innerText.trim().toUpperCase())).length
        check.textContent='UNDERRBUY · сверено '+verified+'/'+links.length+' · уникальных '+read.size+' · с ФИО '+names.length+' · возвраты и отмены '+excluded.length
      }
      document.body.append(check)
      return
    }
    const deadline=Date.now()+20000
    let rows=[]
    do {
      await new Promise(resolve=>setTimeout(resolve,350))
      rows=sentRows(document)
    }while(!rows.length&&![...document.querySelectorAll('li a[href]')].some(a=>/^BY\d/i.test(a.innerText.trim()))&&Date.now()<deadline)
    // A name can span pages. Never claim a number from a truncated day.
    const more=()=>[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&/^Показать ещё\s+10$/i.test(b.innerText.trim()))
    const links=()=>[...document.querySelectorAll('a[href]')].filter(a=>a.getClientRects().length&&/^BY\d/i.test(a.innerText.trim()))
    const ordinal=d=>d.split('.').reverse().join('')
    const earlier=()=>rows.some(r=>ordinal(r.date)<ordinal(job.day))
    let covered=false
    while(job.day&&Date.now()<deadline){
      const excluded=[]
      rows=sentRows(document,excluded)
      const n=links().length
      if(!n||new Set([...rows.map(r=>r.track),...excluded]).size!==n||n!==rows.length+excluded.length||rows.some((r,i)=>i&&ordinal(rows[i-1].date)<ordinal(r.date)))break
      const next=more()
      if(earlier()||(!next&&n%10!==0)){covered=true;break}
      if(!next||next.disabled||n>=100)break
      next.click()
      while(links().length===n&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,200))
    }
    await send('queueResult',{op:job.op,result:{kind:'history',covered,matches:matchHistory(rows,job)}})
  })()
}
