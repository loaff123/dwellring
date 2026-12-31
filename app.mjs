import {solve,evaluate,csv,intervals,letters} from './core.mjs'
import {presets} from './presets.mjs'

const $=id=>document.getElementById(id)
const put=(id,v)=>$(id).textContent=v
const colors=['#69d8c1','#ffc568','#fa8f78','#92b7fa','#d7a4fa','#e2e870','#ec98b8','#9edfec']
const L=(a,b)=>zh?b:a
let zh=false,input,r,selected=1,blank=true,sample=0,other,manual=null
const period=()=>input.slot*r.order.length
const pct=v=>(100*v/period()).toFixed(1)+'%'
const two=v=>String(v).padStart(2,'0')
const time=s=>Math.floor(s/60)+':'+two(s%60)
const title=i=>zh && sample<3 ? [['发车时刻','自行车租赁','夜市','画廊'],['场次','咖啡厅','票务'],['观光列车','天气','地图']][sample][i] : input.messages[i].name

function labels(){
  document.documentElement.lang=zh?'zh-CN':'en'
  const text={
    jumpTitle:['Go to layout','跳至排期'],go:['Go','查看'],sub:['Signage loop planner','数字标牌排播'],lang:['简体中文','English'],csv:['↓ Loop CSV','↓ 排播 CSV'],
    ls:['Example','案例'],ld:['Visit · seconds','停留秒数'],lp:['Optimise for','优化目标'],apply:['Replan','重排'],edit:['Edit loop','编辑循环'],
    eh:['Loop settings','循环设置'],jsonTitle:['Input JSON','输入 JSON'],use:['Plan this loop','生成排期'],cancel:['Close','关闭'],
    format:['2–8 messages, 20 slots at most. Each letter A–H identifies one message in order. Pin its positions with that letter or leave a dot for a free slot. Give each a name, a play count, a duration in seconds up to the slot length and a weight from 1 to 20. Slot length 1–60 s, visit 1–3600 s. All numbers are integers.','依次用 A–H 表示 2 至 8 条消息，总计最多 20 个时段。pins 中用字母固定消息，用小数点留空。填入名称、播放次数、时长（不超过时段）和权重（1 至 20）。每段 1 至 60 秒，停留 1 至 3600 秒，均为整数。'],
    loop:['Playback order','播放顺序'],arrivals:['Arrival opportunities','到达时间覆盖'],worst:['Lowest coverage','最低覆盖'],
    hit:['Full play fits','可看完'],miss:['No full play','无法看完'],lost:['Lost to blank','失播损失'],
    other:['Compare policies','策略对照'],save:['↓ Input JSON','↓ 输入 JSON'],manualTitle:['Test an order','自测排期'],check:['Compare','比较'],
    note:['Both policies maximise minimum coverage, then normal weighted coverage. Only protection also minimises the largest weighted loss as a tiebreaker. The other policy shows its first optimal order. Tied orders can respond differently to a blank.','两种策略都先最大化最低覆盖，再最大化正常加权覆盖。仅保护策略继续最小化最大加权损失。另一策略显示第一种最优排期，并列排期的失播风险可能不同。'],
    foot:['Modelled timing only. Visits start uniformly around a repeating loop. Short spots leave the rest of their slot empty. A blank repeats at one fixed position without shifting later starts. This calculation cannot measure attention. All examples are synthetic.','仅模拟时间条件。到达时间在循环内均匀分布，短消息播完后留空。失播发生在每一轮的同一位置，后续时段不提前。结果不能衡量实际注意力。所有示例均为合成案例。']
  }
  for(const [key,pair] of Object.entries(text))put(key,L(...pair))
  const names=L(['Station','Cinema','Single play','Custom'],['车站','影院','单次播放','自定义'])
  $('sample').replaceChildren(...names.slice(0,sample===3?4:3).map((s,i)=>new Option(s,i)))
  $('sample').value=sample
  $('policy').replaceChildren(new Option(L('One blank slot','单时段失播'),'1'),new Option(L('Normal playback','正常播放'),'0'))
  $('policy').value=Number(input.protect)
  $('dwell').value=input.dwell
  for(const [k,en,cn] of [['prior','Previous slot','上一时段'],['after','Next slot','下一时段'],['prev','Previous layout','上一排期'],['next','Next layout','下一排期']])$(k).setAttribute('aria-label',L(en,cn))
}

function weakest(){
  let low=Infinity,idx=1
  for(const row of r.rows)for(const d of row.drops)
    if(d.covered<low){low=d.covered;idx=d.slot}
  return idx
}

function draw(){
  const n=r.order.length
  const stats=[
    [L('Minimum coverage','最低覆盖'),pct(r.floor),r.floor+' / '+period()+' s'],
    [L('Weighted total','加权总和'),r.total,L('normal · weighted s','正常播放 · 加权秒')],
    [L('Worst weighted loss','最大加权损失'),input.protect?r.loss:'—',L('one blank · weighted s','单时段失播 · 加权秒')],
    [L('Optimal orders','最优排期数'),r.count,L('numbered slots','按时段编号区分')]
  ]
  $('stats').innerHTML=stats.map(([k,v,h])=>'<div>'+k+'<strong>'+v+'</strong>'+h+'</div>').join('')
  put('speed',time(period())+' · '+n+' × '+input.slot+' s')
  const step=360/n, fill=[]
  $('slots').replaceChildren(...[...r.order].map((id,j)=>{
    const color=colors[letters.indexOf(id)],a=j*2*Math.PI/n
    fill.push(color+' '+(j*step+.6)+'deg '+((j+1)*step-.6)+'deg')
    const b=document.createElement('button')
    b.style.cssText='--chip:'+color+';left:'+(50+41.5*Math.sin(a))+'%;top:'+(50-41.5*Math.cos(a))+'%;'
    b.textContent=id
    const fixed=input.pins[j]!=='.'
    if(fixed)b.className='fixed'
    b.setAttribute('aria-label',L('Slot ','时段 ')+(j+1)+' · '+id+(fixed?L(' pinned',' 已锁定'):''))
    b.onclick=()=>select(j+1)
    return b
  }))
  $('rim').style.background='conic-gradient(from '+(-step/2)+'deg,'+fill.map((s,j)=>s+', transparent '+((j+1)*step-.6)+'deg '+((j+1)*step+.6)+'deg').join(',')+')'
  $('rankInput').value=r.rank
  put('rangeError','')
  put('rank',L('Layout ','排期 ')+r.rank+' / '+r.count)
  $('prev').disabled=r.rank==='1'
  $('next').disabled=r.rank===r.count
  compare()
  select(selected)
}

function select(j){
  selected=j
  const pos=j-1,id=r.order[pos],i=letters.indexOf(id),m=input.messages[i],row=r.rows[i]
  const from=pos*input.slot
  const amount=row.drops.find(d=>d.slot===j).covered
  for(const [k,b] of [...$('slots').children].entries())b.setAttribute('aria-pressed',k===pos)
  put('slot',L('Slot ','时段 ')+two(j)+' · '+id)
  put('who',title(i)); $('who').title=title(i)
  put('when',time(from)+' – '+time(from+m.seconds))
  put('impact',blank?L('Loss ','损失 ')+(row.nominal-amount)+' s':L('No blank','正常播放'))
  put('pin',input.pins[pos]==='.'?L('Pin ','锁定 ')+id:L('Unpin ','解锁 ')+id)
  put('owners',L('Optimal here · ','此处可选 · ')+[...r.possible[pos]].join(' / '))
  put('toggle',blank?L('Restore slot','恢复播放'):L('Blank slot','模拟失播'))
  put('guide',L('Choose a letter clockwise from the top. Dots mark fixed slots. The strips show when a visitor can arrive and still see a complete message.','从顶部顺时针选择消息。圆点表示已固定的时段。色带表示能看完一整条消息的到达时间。'))
  const tracks=r.rows.map((v,k)=>{
    const item=input.messages[k],active=blank && k===i
    const actual=active?amount:v.nominal
    const bars=(drop,cls)=>intervals(input,r.order,k,drop).map(([a,b])=>
      '<i class="'+cls+'" style="left:'+100*a/period()+'%;width:'+100*(b-a)/period()+'%"></i>').join('')
    const track=document.createElement('div')
    track.className='track'
    track.style.setProperty('--chip',colors[k])
    track.innerHTML='<div class="line"><span class="tag" style="background:var(--chip)">'+v.letter+'</span><span class="name"></span><span class="info">'+item.plays+' × '+item.seconds+' s · '+L('wt ','权重 ')+item.weight+'</span><span class="grow"></span><b>'+(active?v.nominal+' → ':'')+actual+' s · '+pct(actual)+'</b></div><div class="timeline" aria-hidden="true">'+(active?bars(0,'hatch'):'')+bars(active?j:0,'')+'</div>'
    track.querySelector('.name').textContent=title(k)
    return track
  })
  $('tracks').replaceChildren(...tracks)
  $('tracks').insertAdjacentHTML('beforeend','<div class="timeaxis"><span>0 s</span><span>'+period()/2+' s</span><span>'+period()+' s</span></div>')
  put('explain',(blank?L('Slot '+j+' is blank on every turn. ','第 '+j+' 时段每轮都失播。'):L('All slots play. ','所有时段正常播放。'))+
    (input.protect?L('The minimum above tests every possible blank, one at a time.','上方最低覆盖逐一考虑了每个可能失播的时段。'):L('The minimum above assumes normal playback.','上方最低覆盖按正常播放计算。')))
}

function compare(){
  const card=(title,s)=>{
    const a=evaluate({...input,protect:true},s.order)
    const floor=Math.min(...a.rows.map(v=>v.nominal))
    return '<div><b>'+title+'</b><code>'+s.order+'</code><span>'+L('Minimum · normal ','最低覆盖 · 正常 ')+floor+' s'+L(' / worst blank ',' / 最差失播 ')+a.floor+' s</span><span>'+L('Weighted total ','加权总和 ')+a.total+L(' · max loss ',' · 最大损失 ')+a.loss+'</span></div>'
  }
  const safe=input.protect?r:other, normal=input.protect?other:r
  $('table').innerHTML=card(L('One-slot protection','考虑单时段失播'),safe)+card(L('Normal playback','正常播放'),normal)+(manual?card(L('Your order','自测排期'),manual):'')
}
function run(data,which=sample,rank='1',keep=false){
  try{
    const result=solve(data,rank)
    const alt=solve({...data,protect:!data.protect})
    input=data;r=result;other=alt;sample=which
    manual=null
    put('error','');put('bad','')
    $('view').hidden=false
    editing(false)
    $('order').value=r.order
    if(!keep){selected=weakest();blank=data.protect}
    labels()
    draw()
  }catch(e){
    put('error',L('Cannot plan. ','无法排期。')+e.message)
    $('view').hidden=true
  }
}
$('lang').onclick=()=>{
  const d=$('dwell').value,p=$('policy').value
  zh=!zh;labels();draw()
  $('dwell').value=d;$('policy').value=p
}
$('sample').onchange=e=>{const i=+e.target.value;run(i===3?input:presets[i],i)}
for(const k of ['dwell','policy'])$(k).oninput=()=>{
  $('view').hidden=true
  put('error',L('Replan to apply your changes.','请点击重排以应用修改。'))
}
$('apply').onclick=()=>run({...input,dwell:+$('dwell').value,protect:$('policy').value==='1'})
function editing(on){
  $('editor').hidden=!on
  for(const id of ['sample','dwell','policy','apply','edit'])$(id).disabled=on
}
$('edit').onclick=()=>{
  editing(true)
  $('view').hidden=true
  $('json').value=JSON.stringify(input,null,2)
  $('json').focus()
}
$('cancel').onclick=()=>run(input,sample,r.rank,true)
$('use').onclick=()=>{
  try{
    if($('json').value.length>65536)throw Error('Input too long')
    run(JSON.parse($('json').value),3)
  }catch{put('error',L('Check JSON syntax and length.','请核对 JSON 格式和长度。'))}
}
$('toggle').onclick=()=>{blank=!blank;select(selected)}
$('prior').onclick=()=>select(selected===1?r.order.length:selected-1)
$('after').onclick=()=>select(selected%r.order.length+1)
$('worst').onclick=()=>{blank=true;select(weakest())}
$('pin').onclick=()=>{
  const pins=[...input.pins]
  pins[selected-1]=pins[selected-1]==='.'?r.order[selected-1]:'.'
  run({...input,pins:pins.join('')},sample,'1',true)
}
$('prev').onclick=()=>run(input,sample,String(BigInt(r.rank)-1n),true)
$('next').onclick=()=>run(input,sample,String(BigInt(r.rank)+1n),true)
$('jump').onsubmit=e=>{
  e.preventDefault()
  const k=$('rankInput').value.trim()
  if(!/^[1-9][0-9]{0,19}$/.test(k) || BigInt(k)>BigInt(r.count)){
    put('rangeError',L('Use an integer from 1 to ','请输入整数，范围为 1 至 ')+r.count)
    return
  }
  run(input,sample,k,true)
}
$('manual').onsubmit=e=>{
  e.preventDefault()
  try{
    manual=evaluate(input,$('order').value.trim().toUpperCase())
    put('bad','')
  }catch(e){manual=null;put('bad',L('Invalid order. ','排期无效。')+e.message)}
  compare()
}
$('order').oninput=()=>{manual=null;put('bad','');compare()}
function download(data,file,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type}))
  a.download=file
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('csv').onclick=()=>download(csv(input,r),'loop.csv','text/csv')
$('save').onclick=()=>download(JSON.stringify(input,null,2)+'\n','loop.json','application/json')
new MutationObserver(()=>{$('csv').disabled=$('view').hidden}).observe($('view'),{attributes:true,attributeFilter:['hidden']})
run(presets[0])
