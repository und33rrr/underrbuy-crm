// Only loaded by the isolated loopback demo.
function demoOrders(count) {
  return Array.from({length:count}, (_,i)=>({
    id:'ord_demo_'+i, product:'Тестовый товар '+(i+1), telegram:'@demo',
    currency:'BYN', clientPrice:20.55, prepayment:i%2?20.55:10,
    status:'awaiting', createdAt:Date.now(), deliveryType:'auto',
    weightKg:1, priceYuan:10, rateYuanToCurrency:4.5, trackNumber:'',
    post:'Тестов Тест Тестович\n000000000\nг. Витебск, пр-т Строителей, 15-2\n11'
  }))
}
