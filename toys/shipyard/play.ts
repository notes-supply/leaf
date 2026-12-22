import { chromium, type Page } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { builds, type Build } from './builds.ts'

const out = process.env.PROOF || homedir()+'/.cache/sr-tmp/shipyard'
mkdirSync(out,{recursive:true})
const url = process.env.YARD_URL || 'http://127.0.0.1:4400/'
const mode = process.argv[2] || 'wins'
const browser = await chromium.launch({
  args:['--mute-audio','--enable-gpu','--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface','--ignore-gpu-blocklist'],
  env: {...process.env, VK_DRIVER_FILES:'/usr/share/vulkan/icd.d/nvidia_icd.json', __EGL_VENDOR_LIBRARY_FILENAMES:'/usr/share/glvnd/egl_vendor.d/10_nvidia.json'}
})
const session = await browser.newBrowserCDPSession()
const {gpu} = await session.send('SystemInfo.getInfo')
const renderer = String(gpu.auxAttributes?.glRenderer)
console.log(renderer,gpu.featureStatus?.['2d_canvas'],gpu.featureStatus?.gpu_compositing)
assert.match(renderer,/RTX 5090/)
const errors: string[] = []
const phone = mode === 'touch'
const context = await browser.newContext({
  viewport: phone ? {width:390,height:664} : {width:1440,height:900}, hasTouch:phone, isMobile:phone
})
const page = await context.newPage()
page.setDefaultTimeout(5000)
page.on('pageerror',e=>{ console.error(e); errors.push(e.message) })
page.on('console',e=>{if (e.type()==='error') console.error(e.text())})
const snap = async (name: string) => {
  await page.screenshot({path:out+'/'+name+'.png',timeout:5000})
}
const click = async (selector: string) => page.locator(selector).click()
const drag = async (a: number[],b: number[]) => {
  await page.mouse.move(a[0],a[1])
  await page.mouse.down()
  await page.mouse.move(b[0],b[1],{steps:5})
  await page.mouse.up()
}

async function grid(p: Page) {
  const box = (await p.locator('#board').boundingBox())!
  const m = box.width<520?22:39, s = Math.floor(Math.min((box.width-2*m)/16,(box.height-2*m)/10))
  return (x: number,y: number) => [box.x+Math.round((box.width-16*s)/2)+s*(x+.5),box.y+Math.round((box.height-10*s)/2)+s*(y+.5)]
}

const read = async () => page.evaluate(() => JSON.parse(localStorage.getItem('yard.1.plots') || '[null,null,null]')[Number(localStorage.getItem('yard.1.bay'))])
const center = async (q: string) => {
  const r = (await page.locator(q).boundingBox())!
  return [r.x+r.width/2,r.y+r.height/2]
}
const waitForResult = async (win: boolean) => {
  await page.locator('#card').waitFor({state:'visible',timeout:35000})
  const result = await page.locator('#card').innerText()
  console.log(result.replaceAll('\n',' / '))
  assert.equal(result.startsWith('You won'),win)
}
const frames = async () => page.evaluate(() => {
  const t = performance.now()
  const durations: number[] = []
  let prev = 0
  const loop = (now:number) => {
    if (prev) durations.push(now-prev)
    prev = now
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  Object.assign(window,{timing:()=>({durations,elapsed:performance.now()-t})})
})

try {
  await page.goto(url)
  await page.locator('#bays button').first().waitFor()
  const at = await grid(page)
  const tap = async (x: number,y: number) => {const [a,b]=at(x,y); await page.mouse.click(a,b)}
  const fit = async (k: string,x: number,y: number) => drag(await center('#'+k),at(x,y))
  const buildShip = async (build:Build) => {
    assert.equal((await read())?.rooms.length || 0,0)
    for (const {x,y,w,h} of build.rooms) await drag(at(x,y),at(x+w-1,y+h-1))
    for (const [k,x,y] of build.parts) await fit(k,x,y)
    for (const [x,y,a,b] of build.lines) await drag(at(x,y),at(a,b))
    await click('#fleet button:nth-child('+(build.enemy+1)+')')
    const d = await read()
    assert.deepEqual(d.rooms,build.rooms)
    assert.deepEqual(d.parts.map(({k,x,y}:{k:string;x:number;y:number})=>[k,x,y]),build.parts)
    console.log(build.name,d.rooms.length+' rooms',d.parts.length+' parts',d.lines.length+' lines')
  }
  if (mode === 'wins' || mode === 'timing') {
    await frames()
    for (let i=0;i<builds.length;i++) {
      await click('#bays button:nth-child('+(1+i%3)+')')
      if (i===3) await click('#clear')
      await buildShip(builds[i])
      const before = await read()
      await click('#fight')
      await click('#speed')
      if (mode === 'wins') await click('#speed')
      if (i===1) {
        await waitForResult(false)
        await click('#refit')
        assert.deepEqual(await read(),before)
        assert.match(await page.locator('#report').innerText(),/Battery wrecked/)
        await drag(at(7,3),at(5,4))
        await click('#fight')
        await click('#speed')
        if (mode === 'wins') await click('#speed')
      }
      await waitForResult(true)
      await click('#refit')
    }
    const stats = await page.evaluate(() => (window as any).timing()) as {durations:number[];elapsed:number}
    const times = stats.durations.sort((a,b)=>a-b)
    console.log('rAF',times.length, 'seconds',stats.elapsed/1000,'p99',times[Math.floor(.99*times.length)],'max',times.at(-1),'>50ms',times.filter(t=>t>50).length)
    await page.reload(); await page.locator('#bays button').first().waitFor()
    assert.equal((await read()).parts.length,builds[3].parts.length)
  }
  if (mode === 'stills') {
    await buildShip(builds[1])
    await page.mouse.move(1100,738)
    await snap('01-skimmer')
    await click('#fight')
    await page.waitForFunction(()=>parseFloat(document.querySelector('#clock')!.textContent!)>=4.8,{},{timeout:8000})
    await click('#pause')
    await snap('02-impact')
    await click('#speed'); await click('#speed'); await click('#pause')
    await waitForResult(false)
    await click('#refit')
    await page.mouse.move(1110,730)
    await snap('03-refit')
    await drag(at(7,3),at(5,4))
    await click('#fight')
    await click('#speed'); await click('#speed')
    await waitForResult(true)
    await snap('04-win')
  }
  if (mode === 'touch') {
    const cdp = await context.newCDPSession(page)
    const touchDrag = async (x: number,y: number,a: number,b: number) => {
      for(let i=0;i<9;i++) {
        const [u,v] = at(x+(a-x)*i/8,y+(b-y)*i/8)
        await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:u,y:v,id:1}]})
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
    const check = () => page.evaluate(() => Array.from(document.querySelectorAll('header,#tools,#range,#rack,#us,#them')).map(e=>
      [e.id||e.tagName,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight]))
    await touchDrag(5,3,10,6)
    for (const [x,y] of [[5,4],[7,4],[10,4]]) {
      const [u,v] = at(x,y)
      await page.touchscreen.tap(u,v)
    }
    console.log('touch edit',await read(),await check())
    await snap('touch-yard')
    await page.locator('#fight').tap()
    await page.locator('#pause').tap()
    console.log('touch flight',await check())
    await snap('touch-flight')
    await page.locator('#back').tap()
    await page.locator('#shield').tap()
    const [u,v] = at(6,5)
    await page.touchscreen.tap(u,v)
    console.log('touch fit',await read())
  }
  if (mode === 'tools') {
    const mask = await page.addStyleTag({content:'body * { -webkit-text-fill-color:transparent !important }'})
    const start = Date.now()
    await drag(at(4,3),at(9,6))
    for (const [x,y] of [[4,4],[6,4],[9,4]]) await tap(x,y)
    assert.deepEqual((await read()).parts.map((p:{k:string})=>p.k),['motor','core','dart'])
    await click('#fight')
    await mask.evaluate(e=>{e.parentNode?.removeChild(e)})
    console.log('First launch in',Date.now()-start,'ms')
    await click('#pause')
    await click('#us .hand:nth-child(2) nav button:first-child')
    await page.locator('#us .map').click()
    await page.locator('#them .map').click()
    await page.locator('#board').click({position:{x:135,y:140}})
    assert.equal(await page.locator('#pilot').textContent(),'Resume auto')
    await click('#orbit'); await click('#pilot')
    await click('#back')
    await drag(at(9.46,5),at(11.48,5))
    assert.equal((await read()).rooms[0].w,8)
    await click('#move'); await drag(at(6,4),at(5,5))
    assert.deepEqual((await read()).parts[1],{id:2,k:'core',x:5,y:5})
    await click('#line'); await drag(at(5,5),at(8,5))
    assert.equal((await read()).lines.length,1)
    await fit('shield',6,6)
    assert.equal((await read()).lines.length,2)
    await click('#undo'); await click('#redo')
    await drag(at(5,5),at(8,5))
    assert.equal((await read()).lines.length,3)
    const original = await read()
    await click('#inspect')
    for(let i=1;i<=4;i++) {await click('#fleet button:nth-child('+i+')');assert.equal(await page.locator('#study').isVisible(),true)}
    await click('#copy'); assert.notDeepEqual(await read(),original)
    await click('#undo'); assert.deepEqual(await read(),original)
    await click('#sound'); assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false')
    await page.reload(); await page.locator('#bays button').first().waitFor()
    assert.deepEqual(await read(),original)
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false')
    console.log('Pilot, aim, crew, stretch, move, wire, inspect, undo, redo, reload and sound passed')
  }
  assert.deepEqual(errors,[])
} catch (e) {
  await snap('failure')
  throw e
} finally { await context.close(); await browser.close() }
