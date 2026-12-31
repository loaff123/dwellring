import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {solve,validate,evaluate,csv,intervals} from './core.mjs'
import {presets} from './presets.mjs'

const [station,cinema,single]=presets
const score=s=>[s.floor,s.total,s.loss]
test('station protection changes the order and sacrifices normal coverage',()=>{
  const a=solve(station), b=solve({...station,protect:false})
  assert.deepEqual(score(a),[84,1790,200])
  assert.deepEqual(score(b),[130,1820,0])
  assert.deepEqual(score(evaluate(station,b.order)),[80,1820,230])
  assert.equal(a.order,'ABCADBCADCBAD')
})
test('all four ranks and marginal slot choices match',()=>{
  const witnesses=new Set([1,'2',3,'4'].map(k=>solve(station,k).order))
  assert.equal(witnesses.size,4)
  const r=solve(station)
  assert.equal(r.count,'4')
  for(const [j,options] of r.possible.entries())
    assert.equal([...new Set([...witnesses].map(x=>x[j]))].sort().join(''),options)
  for(const k of [0,'0','1.2','02',5,'5',NaN,Infinity,1e20])assert.throws(()=>solve(station,k))
})
test('a single reserved spot survives even if every other one is free',()=>{
  const r=solve({...station,pins:'A..A..C...BA.'})
  assert.equal(r.count,'2')
  assert.equal(r.possible[3],'A')
})
test('fully pinned layout, empty tails and ranks',()=>{
  const fixed={...station,pins:'ABCADBCADCBAD'}
  const r=solve(fixed)
  assert.equal(r.count,'1')
  assert.deepEqual(r.possible,[...fixed.pins])
})
test('equal nominal optima can have different weighted risks',()=>{
  const unprotected={...cinema,protect:false}, risks=new Set()
  for(let k=1;k<=60;k++)risks.add(evaluate(cinema,solve(unprotected,k).order).loss)
  assert.deepEqual([...risks].sort((a,b)=>a-b),[300,396,531])
})
test('loss of a singleton and zero-width arrival windows',()=>{
  assert.equal(solve(single).floor,0)
  const z=solve({...single,dwell:5})
  assert.deepEqual(score(z),[0,0,0])
  assert.equal(z.count,'504')
})
test('a long visit covers every repeated message after one blank',()=>{
  const data={...station,dwell:3600},r=solve(data)
  assert.equal(r.floor,130)
  assert.equal(r.loss,0)
  assert.equal(r.count,String(362880/(2*2*2*6)))
})
test('terminal wrap, full duration and start exactly on the boundary',()=>{
  const data={slot:10,dwell:13,protect:true,pins:'ABA',messages:[
    {name:'A',plays:2,seconds:5,weight:1},{name:'B',plays:1,seconds:3,weight:1}]}
  assert.deepEqual(intervals(data,'ABA',0),[[12,20],[22,30]])
  assert.deepEqual(intervals(data,'ABA',1),[[0,10]])
  assert.deepEqual(intervals(data,'ABA',0,3),[[22,30]])
  assert.deepEqual(intervals(data,'ABA',1,2),[])
})
test('all plotted intervals agree with block removal and actual visit timing',()=>{
  for(const input of presets){
    const r=solve(input),period=input.slot*r.order.length
    for(let slot=0;slot<=r.order.length;slot++)for(const [k,m] of input.messages.entries()){
      const row=r.rows[k],arcs=intervals(input,r.order,k,slot)
      const value=row.drops.find(x=>x.slot===slot)?.covered??row.nominal
      assert.equal(arcs.reduce((sum,[a,b])=>sum+b-a,0),value)
      for(let t=.5;t<period;t++){
        const direct=[...r.order].some((id,i)=>id===row.letter && i+1!==slot &&
          (i*input.slot-t+period)%period+m.seconds<=input.dwell)
        assert.equal(arcs.some(([a,b])=>a<t && t<b),direct)
      }
    }
  }
})
test('bad dimensions, pins, unknown fields and spreadsheet expressions rejected',()=>{
  for(const bad of [{pins:'A'.repeat(13)},{pins:'.'},{slot:0},{dwell:1.5},{protect:1},{other:2}])
    assert.throws(()=>validate({...station,...bad}))
  for(const bad of [{name:'=1+1'},{name:'a,b'},{plays:0},{seconds:11},{weight:1.2}]){
    const d=structuredClone(station)
    Object.assign(d.messages[0],bad)
    assert.throws(()=>solve(d))
  }
  assert.throws(()=>evaluate(station,'ABCADBCADCBAC'))
  assert.throws(()=>evaluate(station,'BACADBCADCBAD'))
})
test('an over-budget shape is rejected before search',()=>{
  const large={...station,pins:'.'.repeat(20),messages:station.messages.map(m=>({...m,plays:5}))}
  assert.throws(()=>solve(large),/budget/)
})
test('extremely unbalanced multiplicities and a fully saturated gate',()=>{
  const data={...station,dwell:500,pins:'.'.repeat(20),messages:station.messages.slice(0,2).map((m,i)=>({...m,plays:i?1:19}))}
  assert.equal(solve(data).count,'20')
})
test('file path, demo, schedule checks and CSV match',()=>{
  const run=(...args)=>execFileSync('node',['cli.mjs',...args],{encoding:'utf8'})
  const r=solve(station)
  assert.deepEqual(JSON.parse(run('example.json')),r)
  assert.deepEqual(JSON.parse(run('demo','--check',r.order)),evaluate(station,r.order))
  assert.equal(run('demo','--csv'),csv(station,r))
  assert.notEqual(spawnSync('node',['cli.mjs','demo','--check','broken']).status,0)
})
test('one-minute six-slot example, three equal pairs, full dwell',()=>{
  const brief={slot:10,dwell:60,protect:true,pins:'......',
    messages:[...'ABC'].map(name=>({name,plays:2,seconds:10,weight:1}))}
  const r=solve(brief)
  assert.deepEqual(score(r),[50,180,10])
  assert.equal(r.count,'90')
  assert.deepEqual(r.possible,Array(6).fill('ABC'))
})
