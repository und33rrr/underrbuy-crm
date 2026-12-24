;(async()=>{
 if(window===window.top||!location.pathname.startsWith('/modal/'))return
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 const names=['goodName','goodCount','goodWeight','goodPriceValidatedByDeclaredCost']
 const fields=k=>[...document.querySelectorAll('input[name="'+k+'"]')].filter(e=>e.getClientRects().length)
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
 let offered=false
 const opened=new Set()
 const timer=setInterval(async()=>{
   if(offered)return
   offered=true
   const goods=await chrome.runtime.sendMessage({action:'cdekGoods'})
   if(!goods?.length){offered=false;return}
   if(!fields('goodName').length){
     for(const title of ['Товары','Грузоместа']){
       const hits=[...document.querySelectorAll('button,[role=button],[role=tab],h2,h3,p,span,div')].filter(el=>el.getClientRects().length&&el.innerText.trim()===title)
       const leaf=hits.filter(el=>!hits.some(other=>other!==el&&el.contains(other)))
       if(leaf.length!==1)continue
       if(!opened.has(title)){opened.add(title);leaf[0].click()}
       break
     }
     offered=false
     return
   }
   clearInterval(timer)
   const btn=document.createElement('button')
   btn.type='button'
   btn.style='padding:10px;border:1px solid green;color:green;background:white'
   const sum=goods.reduce((s,x)=>s+x.count*Math.round(x.price*100),0)/100
   ;(fields('goodName')[0].closest('[role=dialog],form')||document.body).prepend(btn)
   btn.disabled=true
   btn.textContent='Переношу товары из CRM · '+sum+' Br'
   async function populate(){
     try{
       if(fields('goodName').length>goods.length)throw Error()
       for(let i=0;i<goods.length;i++){
         if(fields('goodName').length<=i){
           const add=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Добавить товар')
           if(!add)throw Error()
           add.click()
           for(let n=0;n<30&&fields('goodName').length<=i;n++)await pause(100)
         }
         const x=goods[i]
         for(const [j,value] of [x.name,x.count,x.weight,x.price].entries()){
           const field=fields(names[j])[i]
           if(!field||field.disabled||field.readOnly)throw Error()
           if(field.value&&(j===0?field.value===value:Number(field.value.replace(',','.'))===value))continue
           if(field.value&&(j===0||Number(field.value.replace(',','.'))!==0))throw Error()
           field.focus()
           setter.call(field,String(value))
           for(const type of ['input','change'])field.dispatchEvent(new Event(type,{bubbles:true}))
           field.blur()
           await pause(120)
           if(j===0?field.value!==value:Number(field.value.replace(',','.'))!==value)throw Error()
         }
       }
       if(fields('goodName').length!==goods.length)throw Error()
       btn.textContent='Сверьте все позиции и сумму перед продолжением'
     }catch{btn.textContent='Остановлено. Проверьте каждую строку вручную.'}
   }
   await populate()
 },700)
 setTimeout(()=>clearInterval(timer),1800000)
})()
