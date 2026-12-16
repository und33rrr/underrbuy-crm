// These records are never merged into the synced state or generic JSON backup.
const postKey='underrbuy.local.shipping.v2'
function readPost(){return new Map(JSON.parse(localStorage.getItem(postKey)||'[]'))}
function privatePost(id){return readPost().get(id)||{}}
function writePost(records){localStorage.setItem(postKey,JSON.stringify([...records]))}
function storeAddress(id,field){
  const records=readPost(), record=records.get(id)||{}
  if(record.parcel&&!record.euTrack) throw Error('Посылка в очереди')
  record.post=normalizePost(document.getElementById(field))
  records.set(id,record)
  writePost(records)
}
function localRows(){
  const records=readPost()
  return state.orders.map(({post,parcel,euTrack,...o})=>({...o,...records.get(o.id)}))
}
window.addEventListener('storage',e=>{if(e.key===postKey) renderOrders()})
const chosen = new Set()
function normalizePost(el) {
  const lines = el.value.trim().split(/\r?\n/).map(x=>x.trim().replace(/\s+/g,' '))
  if(lines.length===4) {
    lines[1]=lines[1].replace(/[ ()-]/g,'').replace(/^\+?375(?=\d{9}$)/,'')
    lines[3]=lines[3].replace(/^(?:ОПС\s*)?№?\s*0*/i,'')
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
    if(ids.has(o.id)||o.parcel||o.euTrack||['completed','sent_to_client'].includes(o.status)) throw Error('Повтор или уже отправлено')
    ids.add(o.id)
    const [name,phone,address,office,...extra]=normalizePost({value:o.post||''}).split('\n')
    if(extra.length||!/^\p{L}[\p{L}’-]*(?: [\p{L}’-]+){1,2}$/u.test(name)||!/^\d{9}$/.test(phone)||!address||!/^\d+$/.test(office)||office==='554'||o.currency!=='BYN'||!o.clientPrice)
      throw Error('Проверьте ФИО, телефон, адрес, ОПС и цену BYN — '+o.product)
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
  if(o.euTrack) return '<button class="btn" onclick="navigator.clipboard.writeText(this.innerText)"> '+esc(o.euTrack)+'</button>'
  if(o.parcel) return 'Европочта · в очереди'
  if(!/^ord_\w+$/.test(o.id)) return ''
  return `<label><input type="checkbox" ${chosen.has(o.id)?'checked':''} onchange="chosen[this.checked?'add':'delete']('${o.id}')"> Европочта</label>`
}
function pending(rows) {
  return [...new Map(rows.filter(o=>o.parcel&&!o.euTrack).map(o=>[o.parcel.id,o.parcel])).values()]
}
function amount(p){return p.due?(p.due/100).toFixed(2)+' BYN':'без наложенного'}
function refreshPost(filtered) {
  for(const id of chosen) if(privatePost(id).parcel||!filtered.some(o=>o.id===id)) chosen.delete(id)
  document.getElementById('parcels').innerHTML=pending(localRows()).map((p,i)=>
    `<div class="card">${esc(p.products.join(', '))}<br>${esc([p.name,p.phone,p.address,'ОПС №'+p.office].join(' · '))}<br>
    Минск №554 → №${esc(p.office)} · 1 кг · 11×11×11 см · оплата по настройке сайта · ${amount(p)}<br>
    ${p.started?'Статус неизвестен. Сверьте историю Европочты. <input class="input" readonly placeholder="Трек из помощника" id="ep-'+p.id+'"> <button class="btn" onclick="finishPost('+i+')">Внести подтверждённый трек</button>':
    '<button class="btn" onclick="openPost('+i+')">Скопировать и открыть Европочту</button> <button class="btn" onclick="cancelPost('+i+')">Убрать</button>'}</div>`).join('')+
    (localRows().some(o=>o.parcel&&o.euTrack)?'<button class="btn" onclick="exportPost()">TXT всех подтверждённых</button>':'')
}
async function changePost(fn) {
  try {
    await navigator.locks.request(postKey,()=>{
      const rows=localRows(), records=readPost()
      fn(rows)
      for(const {id,post,parcel,euTrack} of rows) {
        if(post||parcel||euTrack||records.has(id)) records.set(id,{post,parcel,euTrack})
      }
      writePost(records)
      renderOrders()
    })
    return true
  } catch(e){alert(e.message);return false}
}
function prepare(){

  if(!chosen.size) return alert('Выберите заказы')
  const batch=crypto.randomUUID()
  return changePost(rows=>{
    const groups=groupOrders(rows.filter(o=>chosen.has(o.id)))
    for(const g of groups) {
      const parcel={...g,batch,id:crypto.randomUUID()}
      for(const o of rows) if(g.ids.includes(o.id)) o.parcel=parcel
    }
  })
}
function updateParcel(rows,p,action,starting=false) {
  const members=rows.filter(o=>o.parcel?.id===p.id)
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
  if(!await changePost(rows=>updateParcel(rows,p,o=>{o.parcel.started=true},true))) return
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
    updateParcel(rows,p,o=>{o.euTrack=track})
  })) exportPost(p.batch)
}
function exportPost(batch){
  const lines=new Map()
  for(const {parcel:p,euTrack:t} of localRows()) if(t&&p&&(!batch||batch===p.batch))
    lines.set(p.id,[p.products.join(', '),t,p.name,'ОПС №'+p.office+' '+p.address,amount(p)].map(x=>x.replace(/\s+/g,' ')).join(' | '))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([[...lines.values()].join('\r\n')],{type:'text/plain;charset=utf-8'}))
  a.download='Европочта-'+Date.now()+'.txt'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
