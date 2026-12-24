;(async()=>{
 if(window===window.top||!location.pathname.startsWith('/modal/'))return
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 const names=['goodName','goodCount','goodWeight','goodPriceValidatedByDeclaredCost']
 const fields=k=>[...document.querySelectorAll('input[name="'+k+'"]')].filter(e=>e.getClientRects().length)
 const number=v=>Number(v?.replace(/\s/g,'').replace(',','.'))
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
 let offered=false
 const opened=new Set()
 const start=Date.now()
 const timer=setInterval(async()=>{
   if(offered)return
   offered=true
   const goods=await chrome.runtime.sendMessage({action:'cdekGoods'})
   if(!goods?.length){offered=false;return}
   if(!fields('goodName').length){
     if(Date.now()-start>12000&&!document.querySelector('[data-crm-empty]')){
       const dialog=document.querySelector('[role=dialog]')
       if(dialog&&!dialog.querySelector('input,select,textarea')&&dialog.innerText.includes('Данные для таможни')){
         const help=document.createElement('p')
         help.dataset.crmEmpty='1'
         help.textContent='СДЭК не показал поля товаров. Закройте окно и откройте черновик повторно. Проверьте состав перед отправкой.'
         dialog.append(help)
       }
     }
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
   ;(fields('goodName')[0].closest('[role=dialog],form')||document.body).prepend(btn)
   btn.disabled=true
   btn.textContent='Переношу товары из CRM · '+goods.length+' поз.'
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
           if(field.value&&(j===0?field.value===value:number(field.value)===value))continue
           if(field.value&&(j===0||number(field.value)!==0))throw Error()
           field.focus()
           setter.call(field,j===2?String(value).replace('.',','):String(value))
           for(const type of ['input','change'])field.dispatchEvent(new Event(type,{bubbles:true}))
           field.blur()
           await pause(120)
           if(j===0?field.value!==value:number(field.value)!==value)throw Error()
         }
       }
       if(fields('goodName').length!==goods.length)throw Error()
       btn.textContent='Сверьте все позиции и сумму перед продолжением'
       const dialog=fields('goodName')[0].closest('[role=dialog]')
       const goodsStep=dialog?.querySelector('h3')?.innerText.trim()==='Товары'
       const save=dialog&&[...dialog.querySelectorAll('button')].filter(el=>el.getClientRects().length&&(el.innerText.trim()==='Сохранить'||goodsStep&&el.innerText.trim()==='Продолжить')&&!el.disabled)
       if(save?.length===1&&!dialog.querySelector('[aria-invalid=true],input:invalid,input[type=checkbox]')&&goods.every((x,i)=>[x.name,x.count,x.weight,x.price].every((v,j)=>{
         const val=fields(names[j])[i]?.value
         return j?number(val)===v:val===v
       }))){
         const active=await chrome.runtime.sendMessage({action:'cdekGoods'})
         if(JSON.stringify(active)!==JSON.stringify(goods))throw Error()
         save[0].click()
       }
     }catch{btn.textContent='Остановлено. Проверьте каждую строку вручную.'}
   }
   await populate()
 },700)
 setTimeout(()=>clearInterval(timer),1800000)
})()
