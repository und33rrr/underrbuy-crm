const session=chrome.storage.session
chrome.tabs.onRemoved.addListener(id=>session.remove('tab'+id))
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  const url=new URL(sender.url)
  if(sender.frameId!==0)return
  const key='tab'+sender.tab.id
  async function handle(){
    if(url.origin==='https://und33rrr.github.io'&&url.pathname.startsWith('/underrbuy-crm/')&&msg.action==='lookup'&&/^[a-f0-9-]{36}$/.test(msg.id)){
      const k='track'+msg.id, result=(await session.get(k))[k]
      if(result&&result.until>Date.now()) return result.track
      return null
    }
    if(url.origin!=='https://evropochta.by')return
    const saved=(await session.get(key))[key]
    if(url.pathname==='/calc/'&&msg.action==='begin'){
      if(saved&&saved.until>Date.now())throw Error('Для другой посылки откройте новую вкладку')
      await session.set({[key]:{data:msg.data,until:Date.now()+1800000}})
      return true
    }
    if(!saved||saved.until<Date.now())return null
    if(url.pathname==='/order/'&&msg.action==='read')return saved.data
    if(msg.action==='track'&&/^[A-Z0-9-]{6,40}$/.test(msg.track)){
      await session.set({['track'+saved.data.id]:{track:msg.track,until:saved.until}})
      await session.remove(key)
      return true
    }
  }
  handle().then(reply,()=>reply(null))
  return true
})
