import {spawn,execFileSync} from "node:child_process"
import {readFileSync,writeFileSync,mkdtempSync,existsSync} from "node:fs"
import {createServer} from "node:http"
import {join} from "node:path"
import {tmpdir} from "node:os"
const data = name => JSON.parse(readFileSync(join(import.meta.dirname, name+'.json')))
const main = data('main')
const branch = existsSync(join(import.meta.dirname, 'branch.json')) ? data('branch') : null
function measure({shaders,inputs,palette}) {
  const canvas = document.createElement('canvas')
  let failure
  canvas.addEventListener("webglcontextcreationerror",e=>failure=e.statusMessage)
  const gl=canvas.getContext('webgl2')
  if(!gl) throw Error(failure || 'no WebGL2')
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const gpu=gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  const parallel=!!gl.getExtension('KHR_parallel_shader_compile')
  const programs = {}, times = {}
  for(const [name,[vs,fs]] of Object.entries({warm:[shaders.close[0],'#version 300 es\nprecision highp float; out vec4 c;void main(){c=vec4(0.);}'],...shaders})){
    if(!['warm','close','banks','forest','rock','grass','crops'].includes(name))continue
    const start=performance.now()
    const p=programs[name]=gl.createProgram()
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
  const n=256
  const depth=gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,n,n)
  function texture(unit,internal,size,format,type,data) {
    gl.activeTexture(gl.TEXTURE0+unit)
    const t=gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D,t)
    gl.texImage2D(gl.TEXTURE_2D,0,internal,size,size,0,format,type,data)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
    return t
  }
  function target(t) {
    const f=gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('framebuffer')
    return f
  }
  const bytes=new Uint8Array(4096*4096)
  for(let y=0;y<16;y++)for(let x=0;x<16;x++)bytes[(y+2040)*4096+x+2040]=((x+3*y)%14)+16*y
  texture(0,gl.R8UI,4096,gl.RED_INTEGER,gl.UNSIGNED_BYTE,bytes)
  texture(2,gl.R8,1,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([0]))
  const out=target(texture(1,gl.RGBA8,n,gl.RGBA,gl.UNSIGNED_BYTE,null))
  const partial=programs.banks?target(texture(12,gl.RGBA32UI,n,gl.RGBA_INTEGER,gl.UNSIGNED_INT,null)):null
  gl.viewport(0,0,n,n)
  const buf=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buf)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
  const names=partial?['close','banks','forest','rock','grass','crops']:['close']
  for(const name of names) {
    const p=programs[name]
    gl.useProgram(p)
    const at=k=>gl.getUniformLocation(p,k)
    gl.uniform1i(at('ground'),0)
    gl.uniform1i(at('height'),2)
    gl.uniform1i(at('samples'),12)
    gl.uniform2f(at('centre'),2048,2048)
    gl.uniform2f(at('size'),n,n)
    gl.uniform1f(at('scale'),16)
    gl.uniform3fv(at('C'),new Float32Array(palette))
  }
  gl.enable(gl.DEPTH_TEST)
  const pixel=new Uint8Array(4*n*n)
  function draw(full) {
    gl.depthMask(true)
    gl.bindFramebuffer(gl.FRAMEBUFFER,partial||out)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.depthFunc(gl.LESS)
    gl.useProgram(programs.close)
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
    if(partial){
      gl.bindFramebuffer(gl.FRAMEBUFFER,out)
      gl.depthMask(false)
      gl.depthFunc(gl.EQUAL)
      for(const name of names.slice(1)){
        gl.useProgram(programs[name])
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
      }
    }
    gl.readPixels(0,0,full?n:1,full?n:1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    const e=gl.getError()
    if(e)throw Error('draw '+e)
  }
  const t0=performance.now()
  draw(true)
  const first=performance.now()-t0
  let sum=0, clear=0
  for(let i=0;i<pixel.length;i++){
    sum=(Math.imul(sum,31)+pixel[i])>>>0
    if(i%4===3&&!pixel[i])clear++
  }
  function time(){
  const timings=[]
  for(let i=0;i<5;i++){
    const t=performance.now()
    for(let j=0;j<4;j++) draw(false)
    timings.push((performance.now()-t)/4)
  }
  timings.sort((a,b)=>a-b)
  return timings[2]
  }
  const mixed=time()
  const real=atob("S0tLS0tLS0tLS0tLS0sAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB7e3t7e3t7e3t7ewAAe3t7e0tLS0tLS0tLS0tLS0tLSwAANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAe3t7e3sAAAAAAABrAAAAAHtLS0tLS0tLS0tLS0tLS0sAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAe3sAAAAAa2tra2tra2trawAAS0tLS0tLS0tLS0tLS0tLAAAANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra0tLS0tLS0tLS0tLS0tLS0sAADU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABra2tra2tra2tra2tra2tra2tLS0tLS0tLS0tLS0tLS0tLAAAANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2trS0tLS0tLS0tLS0tLS0tLSwAAADU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra0tLS0tLS0tLS0tLS0tLS0tLAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra2tLS0tLS0tLS0tLS0tLS0tLSwAAADU1AAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra2trAEtLS0tLS0tLS0tLS0tLS0tLAAA1NQAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra2trawAAS0tLS0tLS0tLS0tLS0tLSwAAADU1AAAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2tra2tra2sLAABLS0tLS0tLS0tLS0tLS0tLAAA1NQAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2tra2tra2trCwsAAABLS0tLS0tLS0tLS0tLSwAAADU1AAAAAAAAa2trAAAAAGtra2tra2tra2tra2tra2tra2tra2tra2trawsLCwsAAABLS0tLS0tLS0tLS0tLAAA1NQAAAABra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2sLCwsLCwsAAABLS0tLS0tLS0sAAAAAADU1AAAAAGtra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2trCwsLCwsLCwsAAAAAAAAAAAAACwsLAAAANTUAAABra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2trawsLCwsLCwsLCwsLCwsLCwsLCwsLCwAAADU1AAAAa2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2sACwsLCwsLCwsLCwsLCwsLCwsLCwsLAAAANTUAAABra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2trAAsLCwsLCwsLCwsLCwsLCwsLCwsLCwsAAAA1NQAAa2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2trawAACwsLCwsLCwsLCwsLCwsLCwsLCwsLAAAANTUAAABra2tra2tra2tra2tra2tra2tra2tra2tra2tra2tra2sbAAsLCwsLCwsLCwsLCwsLCwsLCwsLCwsAAAA1NQAAAGtra2tra2tra2tra2tra2tra2tra2tra2tra2tra2trGwAACwsLCwsLCwsLCwsLCwsLCwsLCwsLCwAAADU1AAAAa2tra2tra2tra2tra2tra2tra2tra2tra2tra2traxsbAAsLCwsLCwsLCwsLCwsLCwsLCwsLCwsAAAAANTUAAABra2tra2tra2tra2tra2tra2tra2tra2tra2tra2sbGwAACwsLCwsLCwsLCwsLCwsLCwsLCwsLCwAAADU1AAAAAGtra2tra2tra2tra2tra2tra2tra2tra2tra2sAGxsbAAALCwsLCwsLCwsLCwsLCwsLCwsLCwsLAAAANTUAAAAAa2tra2tra2tra2tra2tra2tra2tra2trAAAAexsbGxsAAAsLCwsLCwsLCwsLCwsLCwsLCwsLCwsAAAA1NQAAAGtra2tra2tra2tra2tra2sAAAAAAAAAAHt7AAAbGxsbGwAAAAsLCwsLCwsLCwsLCwsLCwsLCwsLAAAAADU1AAAAa2tra2tra2tra2trawAAe3t7e3t7e3sAAAAAGxsbGxsbGwAACwsLCwsLCwsLCwsLCwsLCwsLCwAAAAAANTUAAABra2tra2tra2trawB7e3t7ewAAAAAAAAAAABsbGxsbGxsbAAAAAAsLCwsLCwsLCwsLCwsLCwsAAAAAAAA1NQAAAGtra2tra2trawB7e3t7AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACwsLCwsLCwsLAAAAAAAAADU1AAAAa2tra2tra2sAe3sAAAAAAAAAAAAAAAAAa2tra2tra2tra2trawAAAAAAAAAAAAsLCwsLCwAAAAAAAAAANTUAAABra2tra2sAewAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2trawAAAAAAAAAAAAALCwsAAAAAAAAAAAA1NQAAAGtra2trAAAAAAAAAAAAAAAAAAAAAABra2tra2tra2tra2tra2trawAAAAAAAAAAAAALAAAAAAAAAAAAADU1AAAAa2sAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2trAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAABra2tra2tra2tra2tra2tra2trawAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2trawAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAAAAAAAAAAAAAAAAAABra2tra2tra2tra2tra2tra2tra2trAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2tra2trawAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAAAAAAAAAAAAAABra2tra2tra2tra2tra2tra2tra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAAAAAAAAAAAAa2tra2tra2tra2tra2tra2tra2tra2trawAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAAAAAAGtra2tra2tra2tra2tra2tra2tra2tra2trAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAAAAAAAAAADla2tra2tra2trAAAAAAAAa2tra2tra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAAAAA5eVra2tAQEAAAAAAAAAAAAAAAGtra2tra2trAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAAAAAAAAAGvlNUBAQEBAAAAAAAAAAAAAAAAAAGtra2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAAAAAABANTVAQEBAQAAAAAAAAAAAAAAAAAAAa2tra2trAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAAAAAQEA1NUBAQEBAAAAAAAAAAAAAAAAAAAAAa2tra2sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAAAAAEBAQDU1QEBAQAAAAAAAAAAAAAAAAAAAAABra2trAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAAAAAABAQEA1NUBAQEAAAAAAAAAAAAAAAAAAAAAAAGtrawAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAAAAAAAAQEBAQDU1QEBAAAAAAAAAAAAAAAAAAAAAAAAAa2sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAAEBAQEBANTVAQAAAAAAAAAAAAAAAAAAAAAAAAABrAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAABAQEBAQEA1NUBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AAAAAAAAQEBAQEBANTVAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAAEBAQEBAQEA1NUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAABAQEBAQEBAQDU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANTUAAAAAQEBAQEBAQEBANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAAEBAQEBAQEBAQDU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AABAQEBAQEBAQEBANTUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQAAQEBAQEBAQEBAQAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1AEBAQEBAQEBAQEAAADU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQBAQEBAQEBAQEBAAAA1NQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADU1QEBAQEBAQEBAQAAAADU1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1NQ==")
  const land=Uint8Array.from(real,x=>x.charCodeAt(0))
  gl.activeTexture(gl.TEXTURE0)
  gl.texSubImage2D(gl.TEXTURE_2D,0,2016,2016,64,64,gl.RED_INTEGER,gl.UNSIGNED_BYTE,land)
  if(partial) {names.splice(1,3);gl.useProgram(programs.close);gl.uniform1i(gl.getUniformLocation(programs.close,"dry"),1)}
  draw(true)
  let realSum=0
  for(const x of pixel)realSum=(Math.imul(realSum,31)+x)>>>0
  return {gpu,parallel,ua:navigator.userAgent,times,first,clear,sum,realSum,draw:[mixed,time()]}

}
const probes=null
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
  const child=spawn(exe,firefox?['-wait-for-browser','-no-remote','-new-instance','-profile',profile,url]:['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--mute-audio','--ignore-gpu-blocklist','--use-angle=d3d11-warp','--disable-gpu-shader-disk-cache',url],{stdio:['ignore','ignore','ignore'],env:{...process.env,MOZ_DISABLE_LAUNCHER_PROCESS:'1'}})
  child.on('error',e=>finish({error:String(e)}))
  child.on('exit',code=>{if(code) finish({error:'exited '+code})})
  const timer=setTimeout(()=>finish({error:'timeout'}),30000)
  try {
    const row=await received
    if(row.error) throw Error(browser+' '+row.error)
    console.log(browser,JSON.stringify(row))
    console.log('RESULT draw',browser,source===main?'main':'branch',row.sum,row.realSum,row.clear,row.first,row.draw)
    if(!/Direct3D11|D3D11/i.test(row.gpu)) throw Error('Expected Direct3D 11, got '+row.gpu)
    return row.times
  } finally {
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    if(child.pid && child.exitCode===null) execFileSync('taskkill',['/T','/F','/PID',String(child.pid)],{stdio:'ignore'})
  }
}
for(const browser of ['firefox','chrome']) {
  const series={main:[],branch:[],probes:[]}
  try {
    for(let i=0;i<2;i++){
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
