import {spawn,execFileSync} from "node:child_process"
import {readFileSync,writeFileSync,mkdtempSync,existsSync} from "node:fs"
import {createServer} from "node:http"
import {join} from "node:path"
import {tmpdir} from "node:os"
const data = name => JSON.parse(readFileSync(join(import.meta.dirname, name+'.json')))
const main = data('main')
const branch = existsSync(join(import.meta.dirname, 'branch.json')) ? data('branch') : null
function measure({shaders,inputs}) {
  const canvas = document.createElement('canvas')
  let failure
  canvas.addEventListener("webglcontextcreationerror",e=>failure=e.statusMessage)
  const gl=canvas.getContext('webgl2')
  if(!gl) throw Error(failure || 'no WebGL2')
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const gpu=gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  const parallel=!!gl.getExtension('KHR_parallel_shader_compile')
  const times = {}
  for(const [name,[vs,fs]] of Object.entries(shaders)){
    const start=performance.now()
    const p=gl.createProgram()
    for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const s=gl.createShader(type)
      gl.shaderSource(s,src)
      gl.compileShader(s)
      gl.attachShader(p,s)
    }
    inputs.forEach((v,i)=>gl.bindAttribLocation(p,i,v))
    gl.linkProgram(p)
    const ok=gl.getProgramParameter(p,gl.LINK_STATUS)
    times[name]=+(performance.now()-start).toFixed(1)
    if(!ok) throw Error(name+' '+gl.getProgramInfoLog(p)+' '+gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)))
  }
  return {gpu,parallel,ua:navigator.userAgent,times}
}
function variations({shaders:{close:[vs,fs]},inputs}){
  const shaders={}
  function omit(name,from,to,sub){
    const a=fs.indexOf(from), b=fs.indexOf(to,a)
    if(a<0||b<0) throw Error(name+' '+from+' '+to)
    shaders[name]=[vs,fs.slice(0,a)+sub+fs.slice(b)]
  }
  omit('noNoise','vec2 p=vec2(x,y)','vec3 patchOf','return fract(x+y+float(s));}')
  omit('noGrassOrFields','float cover=k==11u','void main','return C[0];}')
  omit('noFields','if(k==11u){bool north','return grass;}void main','')
  omit('noSprig','int i=x/15','vec3 grassAt','return base;}') 
  omit('noWoodsOrRock','if(k==1u){uint wood','float cover=k==11u','')
  omit('noWater','if(water||k==0u','float f=hash(x,y,34)','')
  omit('noPatch','if(d==1)return rim','uint at(','return C[0];}')
  return {shaders,inputs}
}
const probes=branch?null:variations(main)
if (process.platform !== "win32") process.exit(0)
async function run(browser,source) {
  const profile=mkdtempSync(join(tmpdir(),'map-'))
  let finish
  const received=new Promise(resolve=>finish=resolve)
  const server=createServer(async(req,res)=>{
    if(req.method==='POST') {
      let body=''
      for await(const chunk of req) body+=chunk
      res.end('ok')
      finish(JSON.parse(body))
    } else {
      res.setHeader('content-type','text/html')
      res.end('<!doctype html><script>function send(o){fetch("/",{method:"POST",body:JSON.stringify(o)})}try{send(('+measure+')('+JSON.stringify(source)+'))}catch(e){send({error:String(e)})}</script>')
    }
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  const firefox=browser==='firefox'
  const exe=join(process.env.ProgramFiles,firefox?'Mozilla Firefox/firefox.exe':'Google/Chrome/Application/chrome.exe')
  const prefs={"webgl.force-enabled":true,"webgl.angle.force-warp":true,"webgl.enable-debug-renderer-info":true,"webgl.sanitize-unmasked-renderer":false,"webgl.angle.force-d3d11":true,"gfx.webrender.all":true,"media.volume_scale":"0.0","browser.shell.checkDefaultBrowser":false,"browser.startup.homepage_override.mstone":"ignore","browser.aboutwelcome.enabled":false,"datareporting.policy.dataSubmissionPolicyBypassNotification":true}
  if(firefox) writeFileSync(join(profile,'user.js'),Object.entries(prefs).map(([k,v])=>'user_pref("'+k+'",'+JSON.stringify(v)+');').join('\n'))
  const child=spawn(exe,firefox?['-wait-for-browser','-no-remote','-new-instance','-profile',profile,url]:['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--mute-audio','--ignore-gpu-blocklist','--use-angle=d3d11-warp','--disable-gpu-shader-disk-cache',url],{stdio:['ignore','ignore',firefox?'inherit':'ignore'],env:{...process.env,MOZ_DISABLE_LAUNCHER_PROCESS:'1'}})
  child.on('error',e=>finish({error:String(e)}))
  child.on('exit',code=>{if(code) finish({error:'exited '+code})})
  const timer=setTimeout(()=>finish({error:'timeout'}),30000)
  try {
    const row=await received
    if(row.error) throw Error(browser+' '+row.error)
    console.log(browser,JSON.stringify(row))
    if(!/Direct3D11|D3D11/i.test(row.gpu)) throw Error('Expected Direct3D 11, got '+row.gpu)
    return row.times
  } finally {
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    if(child.pid && child.exitCode===null) execFileSync('taskkill',['/T','/F','/PID',String(child.pid)],{stdio:'ignore'})
  }
}
for(const browser of ['firefox']) {
  const series={main:[],branch:[],probes:[]}
  try {
    for(let i=0;i<5;i++){
      const order=branch?['main','branch']:['main']
      if(i%2) order.reverse()
      for(const key of order) series[key].push(await run(browser,key==='main'?main:branch))
      if(probes && i<3) series.probes.push(await run(browser,probes))
    }
    for(const [key,rows] of Object.entries(series)){
      for(const name of Object.keys(rows[0]??{})){
        const ms=rows.map(row=>row[name]).sort((a,b)=>a-b)
        console.log('RESULT',browser,key,name,ms[Math.floor(ms.length/2)],ms.at(-1),JSON.stringify(ms))
      }
    }
  } catch(e) { console.error(e); process.exitCode=1 }
}
