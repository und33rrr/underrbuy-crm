const localCRM=new Set(['https://und33rrr.github.io/underrbuy-crm/', 'https://und33rrr.github.io/underrbuy-crm/index.html','http://127.0.0.1:8765/','http://127.0.0.1:8765/index.html'])
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s)
const validTrack=t=>typeof t==='string'&&/^BY\d{6,24}$/.test(t)
function validJob(j){
  return j&&uuid(j.id)&&uuid(j.op)&&(
    j.kind==='history' ? typeof j.name==='string'&&j.name.length<=150&&j.name.length>2&&
    typeof j.address==='string'&&j.address.length<=300&&typeof j.day==='string'&&(!j.day||/^\d{2}\.\d{2}\.\d{4}$/.test(j.day)) :
    j.kind==='calc'&&typeof j.office==='string'&&/^\d{1,6}$/.test(j.office)&&j.office!=='554'&&
    typeof j.address==='string'&&j.address.trim().length>=5&&j.address.length<=250&&
    Number.isSafeInteger(j.due)&&j.due>=0)
}
async function queueMessage(msg,sender,url,key){
  const source=url.origin+url.pathname
  if(msg.version!==1)return null
  if(localCRM.has(source)&&msg.action==='queueStart'&&validJob(msg.job)){
    const {id,op,kind,name,day,office,address,due}=msg.job
    const job=kind==='history'?{id,op,kind,name,address,day}:{id,op,kind,office,address,due}
    const tab=await chrome.tabs.create({url:'about:blank',active:false})
    const k='tab'+tab.id
    try{
      await session.set({[k]:{job,owner:sender.tab.id,until:Date.now()+60000}})
      await chrome.tabs.update(tab.id,{url:'https://evropochta.by/'+kind+'/'})
      return true
    }catch{
      await session.remove(k)
      return false
    }
  }
  const task=(await session.get(key))[key]
  if(!task?.job||task.until<Date.now())return null
  const {job,owner}=task
  if(source!=='https://evropochta.by/'+job.kind+'/')return null
  if(msg.action===job.kind+'Read')return job
  if(msg.action!=='queueResult'||msg.op!==job.op)return null
  const r=msg.result
  if(r?.kind!==job.kind)return null
  if(job.kind==='history'){
    if(typeof r.covered!=='boolean'||!Array.isArray(r.matches)||r.matches.length>100||!r.matches.every(m=>['same','different','unknown'].includes(m.destination)&&validTrack(m.track)&&/^\d{2}\.\d{2}\.\d{4}$/.test(m.date)))return null
  }else if(!['checked','failed','login'].includes(r.status))return null
  await session.remove(key)
  await chrome.tabs.sendMessage(owner,{action:'queueDone',version:1,id:job.id,op:job.op,result:r},{frameId:0})
  if(!sender.tab.active)await chrome.tabs.remove(sender.tab.id)
  return true
}
