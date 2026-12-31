// Seconds are integers. One lost position stays blank on every turn.
export const letters = 'ABCDEFGH'
function requireThat(ok, why) { if (!ok) throw Error(why) }
const integer = (v,a,b) => Number.isInteger(v) && v>=a && v<=b
function shape(obj,keys) {
  return obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).sort().join(' ')===keys
}
export function validate(input) {
  requireThat(shape(input,'dwell messages pins protect slot'),'Expected dwell, messages, pins, protect and slot')
  const {slot,dwell,messages,pins,protect}=input
  requireThat(integer(slot,1,60) && integer(dwell,1,3600),'Slot 1–60 s, dwell 1–3600 s')
  requireThat(typeof protect==='boolean','protect must be boolean')
  requireThat(Array.isArray(messages) && integer(messages.length,2,8),'Use 2–8 messages')
  let n=0
  for(const m of messages){
    requireThat(shape(m,'name plays seconds weight'),'Message needs name, plays, seconds and weight')
    requireThat(typeof m.name==='string' && /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,25}$/u.test(m.name) && m.name.trim()===m.name,'Invalid name')
    requireThat(integer(m.plays,1,20) && integer(m.seconds,1,slot) && integer(m.weight,1,20),'Check plays, seconds and weight')
    n+=m.plays
  }
  requireThat(n<=20 && typeof pins==='string' && pins.length===n,'Use up to 20 plays, one pin character for each')
  const free=messages.map(m=>m.plays)
  for(const ch of pins){
    if(ch==='.')continue
    const i=letters.indexOf(ch)
    requireThat(i>=0 && i<messages.length && --free[i]>=0,'Invalid pin or too many pins')
  }
  return n
}

function positions(mask) {
  const pos=[]
  for(let bits=mask;bits;bits&=bits-1) pos.push(31-Math.clz32(bits&-bits))
  return pos
}

// Each start owns the arrival arc from its predecessor up to itself.
// Erasing it joins its own gap to the next gap before clipping.
function coverage(input,i,mask,detail=false) {
  const {slot,dwell,pins,messages,protect}=input, m=messages[i]
  const pos=positions(mask), width=Math.max(0,dwell-m.seconds)
  const gaps=pos.map((p,j)=>slot*(p-(j?pos[j-1]:pos.at(-1)-pins.length)))
  const clipped=g=>Math.min(g,width)
  const nominal=gaps.reduce((sum,g)=>sum+clipped(g),0)
  let damage=0
  const drops=detail?[]:null
  for(let j=0;j<pos.length;j++){
    const a=gaps[j], b=gaps[(j+1)%pos.length]
    const d=pos.length===1?nominal:clipped(a)+clipped(b)-clipped(a+b)
    if(detail) drops.push({slot:pos[j]+1,covered:nominal-d})
    if(protect) damage=Math.max(damage,d)
  }
  const part={floor:nominal-damage,total:nominal*m.weight,loss:damage*m.weight}
  return detail?{...part,letter:letters[i],nominal,drops}:part
}

export function evaluate(input,order) {
  const n=validate(input), masks=input.messages.map(()=>0)
  requireThat(typeof order==='string' && order.length===n,'Wrong order length')
  for(let j=0;j<n;j++){
    const i=letters.indexOf(order[j])
    requireThat(i>=0 && i<masks.length && (input.pins[j]==='.' || input.pins[j]===order[j]),'Unknown message or pin changed')
    masks[i]|=1<<j
  }
  const rows=masks.map((mask,i)=>{
    requireThat(positions(mask).length===input.messages[i].plays,'Play quota changed')
    return coverage(input,i,mask,true)
  })
  return {order,rows,floor:Math.min(...rows.map(r=>r.floor)),
    total:rows.reduce((sum,r)=>sum+r.total,0),loss:Math.max(...rows.map(r=>r.loss))}
}

const choose=(n,k)=>{
  let v=1
  for(let i=1;i<=k;i++) v=v*(n+1-i)/i
  return Math.round(v)
}
// Pick an order of assigning messages that minimises unpruned transitions.
// States after any prefix are determined by its occupied free positions.
function prepare(input){
  let free=0
  const items=input.messages.map((m,i)=>({i,k:m.plays,locked:0,cache:new Map()}))
  for(let j=0;j<input.pins.length;j++){
    const i=letters.indexOf(input.pins[j])
    if(i<0) free|=1<<j
    else {items[i].locked|=1<<j;items[i].k--}
  }
  const f=positions(free).length, ways=[{edges:0,order:[],used:0,states:0}]
  const all=(1<<items.length)-1
  for(let subset=0;subset<all;subset++){
    const {edges,order,used,states}=ways[subset]
    for(const item of items){
      const next=subset|(1<<item.i)
      if(next===subset)continue
      const size=choose(f,used)
      const cost=edges+size*choose(f-used,item.k)
      if(!ways[next] || ways[next].edges>cost)
        ways[next]={edges:cost,order:[...order,item],used:used+item.k,states:states+size}
    }
  }
  const {order,edges,states}=ways[all]
  let available=f
  for(const item of order){
    item.inverse=item.k>available-item.k
    item.size=Math.min(item.k,available-item.k)
    available-=item.k
  }
  const options=items.reduce((n,m)=>n+choose(f,m.k),0)
  requireThat(edges<=9000000 && states<=155000 && options<=300000,
    'Search budget exceeded. Pin a few more positions or reduce plays.')
  return {free,order,budget:{edges,states,options}}
}

function subsets(mask,k,visit,acc=0) {
  if(!k){visit(acc);return}
  for(let a=mask;a;a&=a-1) subsets(a&(a-1),k-1,visit,acc|(a&-a))
}

export function solve(input, rank='1') {
  const n=validate(input), {free,order,budget}=prepare(input)
  requireThat((typeof rank==='string' && /^[1-9][0-9]{0,19}$/.test(rank)) ||
    (Number.isSafeInteger(rank) && rank>0),'Rank must be a positive integer')
  const each=(d,mask,visit)=>{
    const item=order[d]
    function emit(bits){
      let score=item.cache.get(bits)
      if(!score){
        score=coverage(input,item.i,bits|item.locked)
        item.cache.set(bits,score)
      }
      visit(score,mask^bits,bits)
    }
    if(d===order.length-1)emit(mask)
    else if(item.inverse)subsets(mask,item.size,b=>emit(mask^b))
    else subsets(mask,item.size,emit)
  }
  let memo
  function pass(kind,min=0,cap=Infinity){
    memo=order.map(()=>new Map())
    const base={floor:Infinity,total:0,loss:0,count:1n}
    function go(d,mask){
      if(d===order.length)return base
      const layer=memo[d]
      if(layer.has(mask))return layer.get(mask)
      let out=null
      each(d,mask,(s,left)=>{
        if(s.floor<min || s.loss>cap)return
        const tail=go(d+1,left)
        if(!tail)return
        if(kind===1){
          const floor=Math.min(s.floor,tail.floor)
          if(!out || floor>out.floor)out={floor}
        }else{
          const total=s.total+tail.total
          const loss=Math.max(s.loss,tail.loss)
          if(!out || total>out.total || (kind===2 && total===out.total && loss<out.loss))
            out={total,loss,count:tail.count}
          else if(kind===3 && total===out.total) out.count+=tail.count
        }
      })
      layer.set(mask,out)
      return out
    }
    return go(0,free)
  }
  const {floor}=pass(1)
  const {total,loss}=pass(2,floor)
  // Recount with both bottlenecks fixed. Locally inferior bottlenecks
  // can tie globally if an earlier assignment already sets the limit.
  const {count}=pass(3,floor,loss)
  let skip=BigInt(rank)-1n
  requireThat(skip<count,'Rank exceeds optimal layout count')
  function optimal(d,mask,visit) {
    const want=memo[d].get(mask).total
    each(d,mask,(s,left,bits)=>{
      if(s.floor<floor || s.loss>loss)return
      const t=d+1===order.length?{total:0,count:1n}:memo[d+1].get(left)
      if(t && t.total+s.total===want)visit(left,bits,t.count)
    })
  }
  const choices=Array(n).fill(0), seen=order.map(()=>new Set())
  function collect(d,mask){
    if(d===order.length || seen[d].has(mask))return
    seen[d].add(mask)
    const item=order[d]
    let union=item.locked
    optimal(d,mask,(left,bits)=>{union|=bits;collect(d+1,left)})
    for(const j of positions(union)) choices[j]|=1<<item.i
  }
  collect(0,free)
  const layout=[...input.pins]
  let mask=free
  for(let d=0;d<order.length;d++){
    let picked=false
    optimal(d,mask,(left,bits,size)=>{
      if(picked)return
      if(skip>=size){skip-=size;return}
      for(const j of positions(bits))layout[j]=letters[order[d].i]
      mask=left
      picked=true
    })
    requireThat(picked,'Internal rank mismatch')
  }
  const r=evaluate(input,layout.join(''))
  requireThat(r.floor===floor && r.total===total && r.loss===loss,'Internal score mismatch')
  const possible=choices.map(set=>positions(set).map(i=>letters[i]).join(''))
  return {...r,possible,count:String(count),rank:String(rank),budget}
}

export function csv(input,r){
  const {messages,slot}=input
  const lines=['slot,start_s,id,name,duration_s,pinned,optimal_owners,covered_s,covered_if_blank_s']
  for(let j=0;j<r.order.length;j++){
    const id=r.order[j],i=letters.indexOf(id),m=messages[i],row=r.rows[i]
    lines.push([j+1,j*slot,id,m.name,m.seconds,input.pins[j]!=='.'?1:0,r.possible[j],
      row.nominal,row.drops.find(x=>x.slot===j+1).covered].join(','))
  }
  return lines.join('\n')+'\n'
}

// Phase intervals for visualisation, independent of the gap formula.
// Endpoints have zero measure. A blank preserves the loop clock.
export function intervals(input,order,index,blank=0){
  const period=input.slot*order.length
  const span=Math.min(period,Math.max(0,input.dwell-input.messages[index].seconds))
  if(!span)return []
  const arcs=[]
  for(let j=0;j<order.length;j++){
    if(j+1===blank || order[j]!==letters[index])continue
    const end=j*input.slot, start=end-span
    if(start<0) arcs.push([start+period,period])
    if(end>0) arcs.push([Math.max(start,0),end])
  }
  const merged=[]
  for(const [a,b] of arcs.sort((a,b)=>a[0]-b[0])){
    const prev=merged.at(-1)
    if(prev && prev[1]>=a)prev[1]=Math.max(prev[1],b)
    else merged.push([a,b])
  }
  return merged
}
