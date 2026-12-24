async function privateSender(){
  try{
    const response=await fetch(chrome.runtime.getURL('sender.private.json'))
    const {name,phone}=await response.json()
    if(typeof name==='string'&&name.trim()&&/^\+375\d{9}$/.test(phone))return {name,phone}
  }catch{}
  return null
}
async function cdekMessage(msg,sender,url,key){
  if(msg.action==='cdekSender'&&localCRM.has(url.origin+url.pathname)){
    const sender=await privateSender()
    return sender?sender.name+' · …'+sender.phone.slice(-4):null
  }
  if(msg.action==='cdekSearch'&&localCRM.has(url.origin+url.pathname)&&uuid(msg.token)){
    if(typeof msg.query!=='string'||msg.query.length>220||!msg.query.trim())return false
    const tab=await chrome.tabs.create({url:'about:blank',active:false})
    await session.set({['tab'+tab.id]:{owner:sender.tab.id,cdek:{lookup:msg.query,token:msg.token},until:Date.now()+45000}})
    await chrome.tabs.update(tab.id,{url:'https://my.cdek.by/lkfl/delivery/'})
    return true
  }
  if(msg.action==='cdekOpen'&&localCRM.has(url.origin+url.pathname)&&uuid(msg.id)){
    if(msg.data.missingGoods||!msg.data.goods?.length)return false
    if(msg.resume){
      const existing=Object.entries(await session.get(null)).find(([k,t])=>/^tab\d+$/.test(k)&&t?.id===msg.id&&t.cdek)
      if(existing){
        const [k,t]=existing
        if(t.clicked||t.until<Date.now())return false
        if(JSON.stringify(t.cdek.goods)!==JSON.stringify(msg.data.goods)||t.cdek.unit!==msg.data.unit)return false
        t.owner=sender.tab.id
        await session.set({[k]:t})
        await chrome.tabs.update(Number(k.slice(3)),{active:true})
        return true
      }
    }
    const {name,phone,address,city,country,code,point,box,unit,goods,missingGoods}=msg.data
    if(!point||code!==point.code||code==='MIN42'||!['XS','S','M','L','XL','XXL'].includes(box))return false
    if(!/^\+[1-9]\d{7,14}$/.test(phone)||!name||!address)return false
    if(!['profile','saved'].includes(msg.mode))return false
    const from=msg.mode==='saved'?await privateSender():null
    if(msg.mode==='saved'&&!from)return false
    const tab=await chrome.tabs.create({url:'about:blank'})
    await session.set({['tab'+tab.id]:{id:msg.id,owner:sender.tab.id,cdek:{name,phone,address,city,country,code,from,point,box,unit,goods:missingGoods?[]:goods},until:Date.now()+1800000}})
    await chrome.tabs.update(tab.id,{url:'https://my.cdek.by/lkfl/delivery/'})
    return true
  }
  const task=(await session.get(key))[key]
  if(!task?.cdek||task.until<Date.now())return
  if(msg.action==='cdekGoods'&&sender.frameId!==0&&task.verified)return task.cdek.goods
  if(url.origin!=='https://my.cdek.by')return
  if(msg.action==='cdekRead'&&/^\/lkfl\/delivery\/?$/.test(url.pathname))return task.cdek
  if(task.cdek.lookup){
    if(msg.action!=='cdekPoints'||msg.token!==task.cdek.token)return
    await session.remove(key)
    await chrome.tabs.sendMessage(task.owner,msg,{frameId:0})
    if(!sender.tab.active)await chrome.tabs.remove(sender.tab.id)
    return true
  }
  if(msg.action==='cdekVerified'||msg.action==='cdekSubmit'){
    if(!/^\/lkfl\/delivery\/?$/.test(url.pathname))return
    if(msg.action==='cdekVerified')task.verified=msg.ok===true
    else if(task.verified)task.clicked=Date.now()
    await session.set({[key]:task})
    return true
  }
  if(msg.action==='cdekReceipt')return !!task.clicked&&Date.now()-task.clicked<120000
  if(msg.action==='cdekResult'&&task.clicked&&Date.now()-task.clicked<120000&&/^\d{8,20}$/.test(msg.number)&&msg.path?.replace(/\/$/,'')==='/lkfl/order/'+msg.number){
    const ack=await chrome.tabs.sendMessage(task.owner,{action:'cdekResult',id:task.id,number:msg.number,track:msg.track},{frameId:0})
    if(ack&&msg.track)await session.remove(key)
    return !!ack
  }
}
