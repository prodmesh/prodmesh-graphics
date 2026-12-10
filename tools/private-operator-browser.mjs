// Isolated synthetic review only. No real nodes, external services or church data.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import express from 'express'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_CORE ?? '/opt/codex/cua_node/lib/node_modules/playwright-core')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pmg-private-review-'))
process.env.NODE_ENV = 'production'
process.env.PMG_DB = path.join(root,'test.db')
process.env.PMG_CAS = path.join(root,'cas')
const {createApp} = await import('../server/index.js')
const cas = await import('../server/cas.js')
const db = (await import('../server/db.js')).handle
const app = express()
app.use('/private-wasm',express.static(path.resolve('src/wasm')))
app.use(createApp())
const server = app.listen(0,'127.0.0.1')
await new Promise(r=>server.once('listening',r))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({executablePath:process.env.CHROMIUM ?? '/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan']})
try {
 const page = await browser.newPage({viewport:{width:1600,height:1000}})
 const errors=[]
 page.on('pageerror',e=>errors.push(String(e)))
 await page.goto(origin)
 const fontPath=process.env.PMG_TEST_FONT ?? '../private-toolchain/root/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
 const fontHash=(await cas.put(fs.readFileSync(fontPath))).hash
 const fixture=JSON.parse(fs.readFileSync('testdata/templates/lower-third.json'))
 fixture.fonts=[{family:'DejaVu Sans',weight:400,asset:fontHash}]
 fixture.root.layout.justify='center';fixture.root.layout.align='center'
 fixture.root.layout.padding={top:70,right:70,bottom:70,left:70}
 fixture.root.style={fill:{rgba:[0.025,0.06,0.09,1]}}
 const walk=n=>{
  if(n.content?.font){n.content.font.family='DejaVu Sans';n.content.font.weight=400;n.content.font.size=n.id==='name'?70:40;n.content.binding.transform=['trim'];n.content.max_lines=4}
  for(const c of n.children??[])walk(c)
 }
 walk(fixture.root)
 fixture.fields.forEach(f=>delete f.max_len)
 const template=await page.evaluate(async doc=>{
  const m=await import('/private-wasm/pmg_wasm.js');await m.default()
  const current=JSON.parse(m.migrateDoc(JSON.stringify(doc)))
  const c=m.compile_template(JSON.stringify(current))
  return {doc:current,rev:c.template_rev,manifest:c.manifest,scene:Array.from(c.scene)}
 },fixture)
 await cas.put(Buffer.from(template.scene))
 const mirror=(await cas.put(Buffer.from(JSON.stringify(template.doc)))).hash
 const d=db()
 d.prepare('INSERT INTO templates (id,name,head_rev,created_at,updated_at) VALUES (?,?,?,?,?)').run(fixture.id,'Private review',template.rev,0,0)
 d.prepare('INSERT INTO template_revisions (template_rev,template_id,name,min_reader,manifest,published_at,mirror_hash) VALUES (?,?,?,?,?,?,?)').run(template.rev,fixture.id,'Private review',1,template.manifest,0,mirror)
 const make=(id,label,text,sub,section)=>({id,take_id:null,entry_id:'e-'+id,label,template_id:fixture.id,template_rev:template.rev,data:{name:text,title:sub},destination:{layer:'Main'},destinations:[{node_id:null,output:'out-0',screen_name:'Room screens',layer:'Main',template_rev:template.rev,mode:'auto',blank:false},{node_id:null,output:'out-1',screen_name:'Stream',layer:'Overlay',template_rev:template.rev,mode:'on_request',blank:true}],updated_at:0,section})
 const songs=[make('s1','Verse 1','We gather here with open hands','A new song begins','Verse'),make('s2','Chorus','Hope rises with the morning','We sing as one','Chorus'),make('s1','Verse 1 return','We gather here with open hands','A new song begins','Verse')]
 songs[2].entry_id='e-s1-return'
 const messages=[make('m1','A generous life','A generous life','Private review · synthetic content','Title'),make('m2','Start with what you have','Start with what you have','One practical step this week','Point 1'),make('m3','A question to carry','Who could you encourage today?','Pause and reflect','Response')]
 const all=[...songs,...messages]
 const rundown={id:'private',name:'Private Sunday example',playlists:[{id:'songs',name:'Opening song',mode:'follow',items:songs},{id:'message',name:'Message',mode:'cue',items:messages}],cursor:{rundown:'private',item:'m2',entry:'e-m2',index:4,total:6,label:'Start with what you have',next:'m3',previous:'m1',next_entry:'e-m3',previous_entry:'e-m1'}}
 const node={node_id:'simulated',name:'Simulated node · no output device',reachable:true,version:'private-test',assignment_gen:1,last_seen:Date.now(),state:{outputs:[{id:'out-0',layers:[]}]}}
 const layer={output:'out-0',node:'simulated',layers:[{name:'Main',occupant:{item_id:'m1',item_label:'A generous life',template_rev:template.rev,phase:'hold',timeline:null,t_ms:0,degraded:false}}]}
 const writes=[]
 await page.addInitScript(({layer: initialLayer})=>{
  window.pmgTestTopics={'output:out-0:layers':initialLayer}
  window.pmgTestStreams=[]
  window.EventSource=class {
   constructor(url){this.listeners={};window.pmgTestStreams.push(this);queueMicrotask(()=>{for(const topic of new URLSearchParams(url.split('?')[1]).get('topics')?.split(',')??[]){if(window.pmgTestTopics[topic])this.emit(topic,window.pmgTestTopics[topic])}})}
   addEventListener(t,fn){(this.listeners[t]??=[]).push(fn)}
   emit(topic,data){for(const fn of this.listeners.msg??[])fn({data:JSON.stringify({topic,data})})}
   close(){}
  }
  localStorage.setItem('pmg.operatorViews',JSON.stringify({songs:'songs',message:'message'}))
 },{layer})
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url()),p=u.pathname
  let body
  if(p==='/api/nodes')body={nodes:[node]}
  else if(p==='/api/items')body={items:all}
  else if(p==='/api/rundowns')body={rundowns:[{id:'private',name:rundown.name}]}
  else if(p==='/api/rundowns/private')body=rundown
  else if(p==='/api/rundowns/private/cursor'){
   const change=route.request().postDataJSON();writes.push({path:p,body:change})
   const at=all.find(i=>i.entry_id===change.entry)??all[0];rundown.cursor={...rundown.cursor,item:at.id,entry:at.entry_id,label:at.label};body=rundown.cursor
  } else if(p==='/api/cue'){writes.push({path:p,body:route.request().postDataJSON()});body={result:'applied'}}
  else return route.continue()
  await route.fulfill({json:body})
 })
 await page.goto(origin+'/show')
 await page.getByRole('region',{name:'Message playlist'}).waitFor()
 await page.waitForFunction(()=>[...document.querySelectorAll('.operator-thumbnail canvas')].filter(c=>c.style.visibility==='visible').length===3,{},{timeout:45000})
 // At least one rendered nontransparent pixel; never count a blank canvas as success.
 assert.ok(await page.locator('.operator-thumbnail canvas').first().evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)))
 assert.equal(writes.length,0,'rendering previews must send no writes')
 assert.ok((await page.locator('.c-program__well').boundingBox()).height >= 120, 'program monitor remains visible')
 assert.equal(await page.getByRole('button',{name:'Select Start with what you have'}).getAttribute('aria-pressed'),'true')
 assert.equal(await page.getByRole('button',{name:'Select A generous life'}).getByText('Confirmed on out-0').count(),1)
 const out=process.env.PMG_REVIEW_OUT??'../private-review'
 fs.mkdirSync(out,{recursive:true})
 await page.screenshot({path:path.join(out,'graphics-message.png'),fullPage:true})
 await page.getByRole('button',{name:'Select A question to carry'}).click()
 assert.equal(writes.filter(w=>w.path==='/api/cue').length,0,'Cue card only selects')
 await page.getByLabel('Operator view').selectOption('advanced')
 assert.equal(writes.filter(w=>w.path==='/api/cue').length,0)
 await page.screenshot({path:path.join(out,'graphics-advanced.png'),fullPage:true})
 await page.getByLabel('Operator view').selectOption('message')
 await page.getByLabel('Preview treatment').selectOption('1')
 await page.getByText('This destination is deliberately blank.').first().waitFor()
 assert.equal(writes.filter(w=>w.path==='/api/cue').length,0)
 await page.screenshot({path:path.join(out,'graphics-blank-preview.png'),fullPage:true})
 // Change only the synthetic cursor to enter a Follow playlist, as a real stream would.
 rundown.cursor={...rundown.cursor,item:'s2',entry:'e-s2',label:'Chorus',index:1}
 await page.evaluate(cursor=>{for(const s of window.pmgTestStreams)s.emit('rundown:private:cursor',cursor)},rundown.cursor)
 await page.getByRole('region',{name:'Songs playlist'}).waitFor()
 await page.screenshot({path:path.join(out,'graphics-songs.png'),fullPage:true})
 assert.equal(await page.getByRole('button',{name:'Take Verse 1',exact:true}).count(),1)
 assert.equal(await page.getByRole('button',{name:'Take Verse 1 return'}).count(),1)
 await page.getByRole('button',{name:'Take Verse 1 return'}).click()
 await page.waitForFunction(()=>true)
 // The fallback HTTP cue path remains the existing path; allow socket fallback.
 await new Promise(r=>setTimeout(r,1500))
 assert.equal(writes.filter(w=>w.path==='/api/cue').at(-1)?.body.item,'s1')
 assert.equal(writes.filter(w=>w.path.endsWith('/cursor')).at(-1)?.body.entry,'e-s1-return')
 assert.equal(await page.getByRole('button',{name:'Take Verse 1 return'}).getByText(/Confirmed on/).count(),0,'successful request is not output confirmation')
 assert.deepEqual(errors,[])
 fs.writeFileSync(path.join(out,'graphics-browser-evidence.json'),JSON.stringify({result:'PASS',platform:process.platform,browser:browser.version(),template_rev:template.rev,rendered_thumbnails:3,simulated_node:true,real_output_verified:false,writes,errors},null,2))
 console.log('PASS: production /show; real Rust/WASM thumbnails; Cue selection, Follow repeated entry, view switching, blank preview, separate confirmed state; simulated node only.')
} finally {await browser.close();server.closeAllConnections();server.close();fs.rmSync(root,{recursive:true,force:true})}
