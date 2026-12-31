import fs from 'node:fs'
import {solve,csv,evaluate} from './core.mjs'
import {presets} from './presets.mjs'
try{
  const [file='demo',...args]=process.argv.slice(2)
  if(file!=='demo' && fs.statSync(file).size>65536)throw Error('Input exceeds 64 KiB')
  const input=file==='demo'?presets[0]:JSON.parse(fs.readFileSync(file,'utf8'))
  const json=obj=>console.log(JSON.stringify(obj,null,2))
  if(args.length===1 && args[0]==='--input')json(input)
  else if(args.length===2 && args[0]==='--check')json(evaluate(input,args[1]))
  else{
    const table=args.at(-1)==='--csv'
    if(table)args.pop()
    if(args.length>1)throw Error('Expected demo or path, optional rank and --csv')
    const result=solve(input,args[0])
    if(table)process.stdout.write(csv(input,result))
    else json(result)
  }
}catch(e){console.error(e.message);process.exitCode=1}
