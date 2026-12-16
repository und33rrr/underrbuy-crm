async function lookup(){
  for(const field of document.querySelectorAll('#parcels input[readonly][id^="ep-"]')){
    const track=await chrome.runtime.sendMessage({action:'lookup',id:field.id.slice(3)})
    if(track) field.value=track
  }
}
window.addEventListener('focus',lookup)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)lookup()})
lookup()
