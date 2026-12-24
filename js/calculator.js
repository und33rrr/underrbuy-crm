(() => {
  const root = document.getElementById('page-calculator')
  const field = name => root.querySelector('#calc'+name)
  const rates = ['Rate','Usd','Markup','Bel','Rus']
  const inputs = ['Cost','Kg','Margin',...rates]
  const key = 'underrbuy.postRates.v1'
  const note = 'Тариф и курсы сохраняются в этом браузере только для калькулятора.'
  field('Save').textContent = note
  // Six decimal places per factor, round only the final currency amounts.
  const scale = 1000000n
  function parse(value) {
    const text = value.trim().replace(',','.')
    if (!/^(?:\d{1,12}(?:\.\d{0,6})?|\.\d{1,6})$/.test(text)) return null
    const [whole, fraction=''] = text.split('.')
    return BigInt(whole || '0')*scale + BigInt(fraction.padEnd(6,'0'))
  }
  function format(amount, divisor) {
    const cents = (amount*100n + divisor/2n)/divisor
    return (cents/100n).toLocaleString('ru-RU')+','+String(cents%100n).padStart(2,'0')
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    for (const id of rates) if (typeof saved?.[id]==='string' && parse(saved[id])>0n) field(id).value=saved[id]
  } catch { field('Save').textContent='Не удалось загрузить курсы. Проверьте значения.' }
  function save() {
    if (rates.some(id=>!parse(field(id).value))) {
      field('Save').textContent='Укажите положительный тариф и курсы для сохранения.'
      return
    }
    try {
      localStorage.setItem(key,JSON.stringify(Object.fromEntries(rates.map(id=>[id,field(id).value]))))
      field('Save').textContent=note
    } catch { field('Save').textContent='Не удалось сохранить курсы в браузере.' }
  }
  let copyText = ''
  function update() {
    let error = ''
    const [cost,kg,margin,rate,usd,markup,bel,rus] = inputs.map(id=>{
      const input = field(id)
      const value = parse(input.value)
      const invalid = value===null || (id==='Kg' && value<scale/10n) || (rates.includes(id) && !value)
      input.setAttribute('aria-invalid',String(invalid && !!input.value))
      if (invalid && !error) {
        if (id==='Kg') error='Укажите вес от 0,1 кг.'
        else if (rates.includes(id)) error='Проверьте тариф и курсы.'
        else error=id==='Cost'?'Введите цену товара и вес.':'Укажите наценку или 0.'
      }
      return value
    })
    field('Copy').disabled=!!error
    field('Copy').textContent='Скопировать обе цены'
    if (error) {
      copyText=''
      field('BYN').textContent=field('RUB').textContent='—'
      field('Hint').textContent=error
      return
    }
    const delivery=kg*rate*usd
    const base=cost*scale**2n + delivery + margin*markup*scale
    field('Hint').textContent='Доставка '+format(delivery,scale**3n)+' ¥ · С наценкой '+format(base,scale**3n)+' ¥'
    field('BYN').textContent=format(base*bel,scale**4n)+' BYN'
    field('RUB').textContent=format(base*rus,scale**4n)+' ₽'
    copyText=field('BYN').textContent+' / '+field('RUB').textContent
  }
  root.addEventListener('input',event=>{
    if (event.target.closest('.price-rates')) save()
    update()
  })
  field('Clear').onclick=()=>{
    field('Cost').value=field('Kg').value=''
    update()
    field('Cost').focus()
  }
  field('Reset').onclick=()=>{
    for (const id of rates) field(id).value=field(id).defaultValue
    save()
    update()
  }
  field('Copy').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(copyText)
      field('Copy').textContent='Цены скопированы'
    } catch { field('Copy').textContent='Скопируйте цены вручную' }
  }
  update()
})()
