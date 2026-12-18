const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const q=vm.createContext({crypto})
for(const file of ['matching','queue','history','queue-worker']){
  vm.runInContext(fs.readFileSync(__dirname+'/../chrome-helper/'+file+'.js','utf8'),q)
}
const db=new Map()
for(let i=0;i<30;i++){
  const id=crypto.randomUUID()
  db.set(i,{parcel:{id,ids:[i],name:'Тестов Тест'}})
}
const ids=q.parcelsOf(db).map(p=>p.id)
q.schedule(db,'calc',ids)
assert.throws(()=>q.schedule(db,'calc',ids))
const first=q.saveParcel(db,db.get(0).parcel,{status:'processing'})
q.pauseQueue(db,'pause')
assert.equal(db.get(1).parcel.status,'paused')
assert.equal(db.get(0).parcel.status,'processing')
q.pauseQueue(db,'resume')
assert.equal(q.complete(db,first.id,'stale',{kind:'calc',status:'checked'}),false)
assert(q.complete(db,first.id,first.op,{kind:'calc',status:'checked'}))
assert(!q.complete(db,first.id,first.op,{kind:'calc',status:'checked'}))
q.pauseQueue(db,'cancel')
assert.equal(db.get(29).parcel.status,'draft')
const restored=new Map(JSON.parse(JSON.stringify([...db])))
assert.equal(restored.get(0).parcel.status,'checked')
const p={id:crypto.randomUUID(),ids:[31,32],name:'Тестов Тест',started:true}
for(const id of p.ids)db.set(id,{parcel:{...p}})
assert.throws(()=>q.schedule(db,'calc',[p.id]))
const track='BY000000000001'
const date='01.01.2026'
const rows=[{body:track+' '+date+' Тестов Тест Редактировать',date,track}]
assert.equal(q.matchHistory(rows,{name:'Тестов'}).length,0)
const matches=q.matchHistory(rows,p)
assert.equal(matches.length,1)
function reconcile(confirmedCarrierTrack){
  q.schedule(db,'history',[p.id])
  const active=q.saveParcel(db,db.get(31).parcel,{status:'processing'})
  q.complete(db,p.id,active.op,{kind:'history',matches,confirmedCarrierTrack})
}
reconcile()
assert.equal(db.get(31).parcel.status,'unknown')
assert(!db.get(32).euTrack)
reconcile(track)
for(const id of p.ids)assert.equal(db.get(id).euTrack,track)
assert.throws(()=>q.schedule(db,'history',[p.id]))
assert.throws(()=>q.saveParcel(db,{...first,started:true},{},track))
assert(!q.validJob({id:p.id,op:crypto.randomUUID(),kind:'calc',due:-1,office:'11',address:'Минск'}))
console.log('30 посылок, пауза, отмена, восстановление, повторы и сверка пройдены')

const make=(day,address='г. Витебск, пр-т Строителей, 15')=>({
  id:crypto.randomUUID(),started:true,startedAt:Date.parse(day),address,name:'Тестов Тест'
})
const one=make('2026-01-01T22:00:00Z')
const two=make('2026-01-03T10:00:00Z')
const three=make('2026-01-02T10:00:00Z','Минск, ул. Тестовая, 1')
assert.equal(q.shippingDay(one),'02.01.2026')
const historyRows=[one,two,three].map((item,i)=>({
  track:'BY00000000000'+i,date:q.shippingDay(item),
  body:q.shippingDay(item)+' Тестов Тест Республика Беларусь, '+item.address.replace(', 15',', дом 15')
}))
function choose(item,parcels=[one,two,three],input=historyRows,covered=true){
  return q.uniqueCandidate(parcels,item,{covered,matches:q.matchHistory(input,item)})
}
for(const [i,item] of [one,two,three].entries())assert.equal(choose(item),historyRows[i].track)
assert.equal(choose(one,[one,{...one,id:crypto.randomUUID()}]),null)
assert.equal(choose(one,[one],historyRows.concat({...historyRows[0],track:'BY000000000099'})),null)
assert.equal(choose(one,[one],historyRows,false),null)
assert.equal(choose({...one,startedAt:undefined}),null)
assert.equal(choose({...one,address:'Витебск'}),null)
assert.equal(choose({...one,address:one.address+'А'}),null)
assert.equal(choose(one,[one,{...two,startedAt:undefined}]),null)
assert.equal(choose(one,[one],[historyRows[0],{...historyRows[0],body:'02.01.2026 Тестов Тест'}]),null)
console.log('Повторные отправления и неоднозначные совпадения проверены')

function checkBeforeAndAfter(newTrack){
  const parcel={...one,started:false,ids:[1]}
  const records=new Map([[1,{parcel}]])
  function scan(kind,tracks){
    q.schedule(records,kind,[parcel.id])
    const active=q.saveParcel(records,records.get(1).parcel,{status:'processing'})
    const date=q.shippingDay({startedAt:active.baseline.at})
    q.complete(records,parcel.id,active.op,{kind:'history',covered:true,matches:tracks.map(track=>({date,track,destination:'same'}))})
  }
  scan('baseline',[track])
  assert(!records.get(1).euTrack)
  q.saveParcel(records,records.get(1).parcel,{started:true,startedAt:Date.now()})
  scan('history',newTrack?[track,newTrack]:[track])
  assert.equal(records.get(1).euTrack,newTrack)
  if(!newTrack)assert.equal(records.get(1).parcel.status,'unknown')
}
checkBeforeAndAfter()
checkBeforeAndAfter('BY000000000022')
