importScripts('queue-worker.js','cdek-worker.js')
const session=chrome.storage.session
async function stopTask(id,login=false){
  const key='tab'+id
  const task=(await session.get(key))[key]
  await session.remove(key)
  if(!task?.job)return
  const {job,owner}=task
  const result=login?{kind:job.kind,status:'login'}:null
  await chrome.tabs.sendMessage(owner,{action:'queueDone',version:1,id:job.id,op:job.op,result},{frameId:0}).catch(()=>{})
}
chrome.tabs.onRemoved.addListener(id=>stopTask(id))
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  const url=new URL(sender.url)
  if(sender.frameId!==0&&!(msg.action==='cdekGoods'&&url.origin==='https://international-order-fields.cdek.ru'&&url.pathname.startsWith('/modal/')))return
  const key='tab'+sender.tab.id
  async function handle(){
    if(msg.action?.startsWith('cdek'))return cdekMessage(msg,sender,url,key)
    if(url.origin==='https://evropochta.by'&&url.pathname==='/login/'&&msg.version===1&&msg.action==='loginRequired'){
      await stopTask(sender.tab.id,true)
      return true
    }
    if(localCRM.has(url.origin+url.pathname)&&msg.action==='dispatch'){
      const d=msg.data
      if(!uuid(d?.id)||!uuid(d.dispatch)||!/^\d{9}$/.test(d.phone)||!/^\d{1,6}$/.test(d.office)||d.office==='554'||
         !Number.isSafeInteger(d.due)||d.due<0||typeof d.name!=='string'||typeof d.address!=='string')return false
      const tab=await chrome.tabs.create({url:'about:blank'})
      const k='tab'+tab.id
      await session.set({[k]:{owner:sender.tab.id,data:d,until:Date.now()+1800000}})
      await chrome.tabs.update(tab.id,{url:'https://evropochta.by/calc/'})
      return true
    }
    if(localCRM.has(url.origin+url.pathname)&&msg.version===1&&msg.action==='confirmedLookup'&&uuid(msg.id)){
      const key='track'+msg.id
      const t=(await session.get(key))[key]
      return t?.until>Date.now()&&validTrack(t.track)?t.track:null
    }
    if(['queueStart','historyRead','calcRead','queueResult'].includes(msg.action))return queueMessage(msg,sender,url,key)

    if(url.href==='http://127.0.0.1:8765/tests/demo.html' && msg.action==='preview'){
      const d=msg.data
      if(msg.version!==1 || !d || typeof d.id!=='string' ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(d.id) ||
        d.office!=='11'||d.address!=='г. Витебск, пр-т Строителей, 15-2'||d.due!==1055)return false
      const tab=await chrome.tabs.create({url:'about:blank'})
      try {
        await session.set({['tab'+tab.id]:{dry:true,until:Date.now()+1800000,
          data:{id:d.id,office:d.office,address:d.address,due:d.due,
                name:'Тестов Тест Тестович',phone:'000000000'}}})
        await chrome.tabs.update(tab.id,{url:'https://evropochta.by/calc/'})
        return true
      }catch(e){await session.remove('tab'+tab.id);throw e}
    }
    if(url.origin==='https://und33rrr.github.io'&&url.pathname.startsWith('/underrbuy-crm/')&&msg.action==='lookup'&&/^[a-f0-9-]{36}$/.test(msg.id)){
      const k='track'+msg.id, result=(await session.get(k))[k]
      if(result&&result.until>Date.now()) return result.track
      return null
    }
    if(url.origin!=='https://evropochta.by')return
    const saved=(await session.get(key))[key]
    if(saved?.job)return null
    if(saved?.dry){
      if(saved.until<=Date.now() || msg.action!=='dryRead' || msg.version!==1 ||
         !['/calc/','/order/'].includes(url.pathname))return null
      return saved.data
    }
    if(saved?.owner&&saved.until>Date.now()&&msg.action==='dispatchRead'&&url.pathname==='/calc/'&&!saved.route)return saved.data
    if(url.pathname==='/calc/'&&msg.action==='begin'){
      if(saved?.owner&&saved.data.id===msg.data.id&&!saved.route&&saved.until>Date.now()){
        await session.set({[key]:{...saved,route:msg.route}})
        return true
      }
      if(saved&&saved.until>Date.now())throw Error('Для другой посылки откройте новую вкладку')
      await session.set({[key]:{data:msg.data,until:Date.now()+1800000}})
      return true
    }
    if(!saved||saved.until<Date.now())return null
    if(url.pathname!=='/order/')return null
    if(saved.owner&&(!saved.route||Object.entries(saved.route).some(([k,v])=>url.searchParams.get(k)!==v)))return null
    if(msg.action==='read')return saved.data
    if(msg.action==='armed'){
      await session.set({[key]:{...saved,armed:true}})
      return true
    }
    if(msg.action==='track'&&validTrack(msg.track)&&saved.armed){
      await session.set({['track'+saved.data.id]:{track:msg.track,until:saved.until}})
      await session.remove(key)
      if(saved.owner)await chrome.tabs.sendMessage(saved.owner,{action:'receipt',id:saved.data.id},{frameId:0}).catch(()=>{})
      return true
    }
  }
  handle().then(reply,()=>reply(null))
  return true
})
