// Run with Playwright and Chromium installed. Only reads public destination options.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({channel:'chromium'})
 try{
   const page=await browser.newPage()
   await page.goto('https://evropochta.by/calc/',{waitUntil:'domcontentloaded'})
   await page.waitForFunction(()=>document.querySelectorAll('#warehouse-to option').length>300)
   const labels=await page.locator('#warehouse-to option').allTextContents()
   const data={}
   for(const label of labels.map(s=>s.trim()).filter(Boolean)){
     const match=label.match(/^Отделение №(\d+) (.+)$/)
     if(!match||data[match[1]])throw Error('Проверьте справочник: '+label)
     data[match[1]]=match[2]
   }
   if(!data[554]||Object.keys(data).length<300)throw Error('Неполный список')
   const source='// https://evropochta.by/calc/ · '+new Date().toISOString().slice(0,10)+'\nconst epDirectory='+JSON.stringify(data,null,2)+'\n'
   fs.writeFileSync(path.join(__dirname,'../js/offices.js'),source)
   console.log(Object.keys(data).length)
 }finally{await browser.close()}
})()
