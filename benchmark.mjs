// Synthetic loop designs. All three methods receive the same counts, pins,
// dwell times and score. Priorities weight coverage, never play quotas.
import assert from 'node:assert/strict'
import os from 'node:os'
import { solve, evaluate } from './core.mjs'

const seed = 630351
const trials = 240
const letters = 'ABCDEFGH'

function design(id) {
  // A separate, deliberately selected counterexample. Never included in
  // the 240 trial statistics or three stress tests.
  if(id===trials+3) return {
    slot:15,dwell:57,protect:true,pins:'..B...B.B',
    messages:[{name:'A',plays:3,seconds:15,weight:4},
      {name:'B',plays:3,seconds:1,weight:5},{name:'C',plays:3,seconds:10,weight:9}]
  }
  // Independent xorshift32 stream for each ID.
  let x = (seed + Math.imul(id, 0x9e3779b9)) >>> 0
  const draw = n => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return Math.floor((x >>> 0) / 4294967296 * n)
  }
  const stress = id >= trials
  const n = stress ? [16,18,20][id-trials] : 8 + id%7
  const k = stress ? [4,5,6][id-trials] : 3 + draw(Math.min(5,n>>1)-2)
  const slot = [5,10,15,20,30][draw(5)]
  const protect = stress || draw(3)!==0
  const dwell = slot + draw(Math.floor(slot*n/2))
  const base = !stress && draw(5)===0 ? 1 : 2
  const messages = Array.from({length:k},(_,i)=>({
    name:letters[i], plays:base, seconds:1+draw(slot), weight:1+draw(9)
  }))
  for(let i=k*base;i<n;i++) messages[draw(k)].plays++
  const pool = messages.flatMap(m=>Array(m.plays).fill(m.name))
  const pins = Array(n).fill('.')
  const positions = pins.map((_,i)=>i)
  const locked = stress ? [0,3,5][id-trials] : draw(1+Math.floor(n/3))
  for(let i=0;i<locked;i++){
    const position = positions.splice(draw(positions.length),1)[0]
    pins[position] = pool.splice(draw(pool.length),1)[0]
  }
  return {slot,dwell,protect,pins:pins.join(''),messages}
}

// Smooth weighted round robin. Reserve pinned copies before choosing free
// positions. Charge every play against accumulated credit, including pins.
function smooth(input) {
  const {pins,messages} = input
  const free = messages.map(m=>m.plays)
  for (const pin of pins) if(pin!=='.') free[letters.indexOf(pin)]--
  const credit = messages.map(()=>0)
  let order = ''
  for(const pin of pins){
    let pick = letters.indexOf(pin)
    for(let i=0;i<messages.length;i++){
      credit[i] += messages[i].plays
      if(pin==='.' && free[i]>0 && (pick<0 || credit[i]>credit[pick])) pick=i
    }
    if(pin==='.') free[pick]--
    credit[pick] -= pins.length
    order += letters[pick]
  }
  return {...evaluate(input,order),order}
}

// Positive when a is better. Tied moves keep the first candidate.
function compare(a,b) {
  return a.floor-b.floor || a.total-b.total || b.loss-a.loss
}

// Independently rebuild the starting order. Inspect every free pair at
// each iteration and take the best strict improvement until none remains.
function exchange(input) {
  let current = smooth(input)
  let moves = 0
  while(true){
    let best = current
    const chars = [...current.order]
    for(let i=0;i<chars.length;i++){
      if(input.pins[i]!=='.') continue
      for(let j=i+1;j<chars.length;j++){
        if(input.pins[j]!=='.' || chars[i]===chars[j]) continue
        const copy = chars.slice()
        copy[i] = chars[j]
        copy[j] = chars[i]
        const order = copy.join('')
        const result = evaluate(input,order)
        if(compare(result,best)>0) best = {...result,order}
      }
    }
    if(current===best) return {...current,moves}
    current = best
    moves++
  }
}

const score = r=>[r.floor,r.total,r.loss]
// Independent witness check outside the timed region. Construct circular
// arrival intervals explicitly, split at zero, then merge on the line.
function audit(input,order) {
  const period = order.length*input.slot
  let floor = period, total = 0, loss = 0
  for(const [i,m] of input.messages.entries()){
    const width = Math.max(0,Math.min(period,input.dwell-m.seconds))
    const starts = []
    for(let j=0;j<order.length;j++) if(order[j]===letters[i]) starts.push(j*input.slot)
    function union(skip){
      const intervals = []
      for(const b of starts) if(skip!==b){
        intervals.push([Math.max(0,b-width),b])
        if(b<width) intervals.push([period+b-width,period])
      }
      let len = 0, end = 0
      for(const [a,b] of intervals.sort((u,v)=>u[0]-v[0])){
        len += Math.max(0,b-Math.max(a,end))
        end = Math.max(end,b)
      }
      return len
    }
    const nominal = union()
    const minimum = input.protect ? Math.min(...starts.map(union)) : nominal
    floor = Math.min(floor,minimum)
    total += m.weight*nominal
    loss = Math.max(loss,m.weight*(nominal-minimum))
  }
  return [floor,total,loss]
}
function check(input,result) {
  const {order} = result
  assert.equal(order.length,input.pins.length)
  for(const [i,p] of [...input.pins].entries()) if(p!=='.') assert.equal(order[i],p)
  input.messages.forEach((m,i)=>assert.equal([...order].filter(c=>c===letters[i]).length,m.plays))
  assert.deepEqual(score(result),audit(input,order))
  assert(score(result).every(Number.isSafeInteger))
}

if(process.argv.length>2){
  const id = Number(process.argv[2])
  assert(Number.isInteger(id) && id>=0 && id<=trials+3,'Pass a case ID from 0 to 243')
  console.log(JSON.stringify(design(id),null,2))
} else {
  const start = performance.now()
  const methods = {smooth,exchange,solve}
  const names = Object.keys(methods)
  const rows = [], stress = [], failed = []
  const totalsMs = {smooth:0,exchange:0,solve:0}
  const examples = {}
  const counts = {}
  for(let id=0;id<trials+3;id++){
    const input = design(id)
    const original = JSON.stringify(input)
    const time = {}, results = {}
    // Rotate call order. Timings include setup, scoring and search, but
    // exclude shared input creation and post-hoc assertions.
    for(let i=0;i<names.length;i++){
      const key = names[(i+id)%names.length]
      const begin = performance.now()
      results[key] = methods[key](input)
      const elapsed = performance.now()-begin
      time[key] = +elapsed.toFixed(6)
      if(id<trials) totalsMs[key] += elapsed
      const limit = id<trials ? 4000 : 5000
      if(elapsed>=limit) failed.push({id,key,elapsed,limit})
      assert.equal(JSON.stringify(input),original)
      check(input,results[key])
    }
    const {smooth:a,exchange:b,solve:c} = results
    if(id===0) assert.throws(()=>check(input,{...c,total:c.total+1}),assert.AssertionError)
    const row = {id,input,orders:[a.order,b.order,c.order],scores:[score(a),score(b),score(c)],moves:b.moves,time}
    if(compare(b,a)<0 || compare(c,b)<0) failed.push({id,reason:'objective regression'})
    if(id>=trials){
      stress.push(row)
      continue
    }
    rows.push(row)
    const group = input.protect ? 'protected' : 'nominal'
    const g = counts[group] ??= {cases:0,beatSmooth:0,beatExchange:0,exchangeTies:0,
      higherFloor:0,higherTotalAtSameFloor:0,lowerLossAtSameFloorAndTotal:0}
    g.cases++
    if(compare(c,a)>0) g.beatSmooth++
    if(compare(c,b)>0){
      g.beatExchange++
      if(c.floor>b.floor){
        g.higherFloor++
        if(input.protect) examples.protectedFloorGain ??= id
      } else if(c.total>b.total) g.higherTotalAtSameFloor++
      else { g.lowerLossAtSameFloorAndTotal++; examples.lossOnly ??= id }
      examples[group+'SwapTrap'] ??= id
    } else if(compare(c,b)===0){
      g.exchangeTies++
      if(!compare(c,a)) examples.noGain ??= id
    }
  }
  // Stress the lexicographic priority separately. Improving the floor
  // may sacrifice total coverage and increase worst weighted loss.
  const id = trials+3
  const input = design(id)
  const local = exchange(input), exact = solve(input)
  for(const result of [local,exact]) check(input,result)
  assert(exact.floor>local.floor && exact.total<local.total && exact.loss>local.loss)
  const tradeoff = {id,input,local:{order:local.order,score:score(local)},
    exact:{order:exact.order,score:score(exact)}}
  const peakKiB = process.resourceUsage().maxRSS
  if(peakKiB>=384*1024) failed.push({peakKiB,limitKiB:384*1024})
  const summary = {tradeoff,passed:!failed.length,failed,seed,trials,counts,examples,
    trialAndStressWitnesses:3*(rows.length+stress.length),damagedScoreCaught:true,methodOrder:names,scoreOrder:['floor','total','loss'],totalsMs,
    wallMs:performance.now()-start,peakKiB,node:process.version,platform:process.platform,cpu:os.cpus()[0].model}
  console.log(JSON.stringify({summary,rows,stress}))
  if(failed.length) process.exitCode=1
}
