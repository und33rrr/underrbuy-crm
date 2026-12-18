const button=document.querySelector('#probe')
const result=document.querySelector('#result')
document.querySelector('#connection').textContent='Расширение подключено · тестовый режим'
button.disabled=false
button.addEventListener('click',async event=>{
  if(!event.isTrusted||button.disabled)return
  button.disabled=true
  try {
    const data=JSON.parse(button.dataset.parcel)
    const ok=await chrome.runtime.sendMessage({action:'preview',version:1,data})
    if(ok) {result.textContent='Калькулятор открыт. Проверьте результат во вкладке Европочты.';return}
  } catch {}
  result.textContent='Не удалось открыть калькулятор. Проверьте расширение.'
  button.disabled=false
})
