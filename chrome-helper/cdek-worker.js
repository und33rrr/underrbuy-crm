async function cdekMessage(msg,sender,url,key){
  if(msg.action==='cdekOpen'&&localCRM.has(url.origin+url.pathname)&&uuid(msg.id)){
    const {name,phone,address,city,country,code}=msg.data
    if(!/^\+[1-9]\d{7,14}$/.test(phone)||!name||!address)return false
    const tab=await chrome.tabs.create({url:'about:blank'})
    await session.set({['tab'+tab.id]:{id:msg.id,owner:sender.tab.id,cdek:{name,phone,address,city,country,code},until:Date.now()+1800000}})
    await chrome.tabs.update(tab.id,{url:'https://my.cdek.by/lkfl/delivery/'})
    return true
  }
  if(url.origin!=='https://my.cdek.by')return
  const task=(await session.get(key))[key]
  if(!task?.cdek||task.until<Date.now())return
  if(msg.action==='cdekRead'&&/^\/lkfl\/delivery\/?$/.test(url.pathname))return task.cdek
  if(msg.action==='cdekResult'&&/^\d{8,20}$/.test(msg.number)){
    await chrome.tabs.sendMessage(task.owner,{action:'cdekResult',id:task.id,number:msg.number},{frameId:0})
    await session.remove(key)
    return true
  }
}
