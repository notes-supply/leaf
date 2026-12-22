import { icon, type Pen } from './art'
import { type Point } from './plan'

export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
export const button = (q: string) => $<HTMLButtonElement>(q)
export const canvas = (q: string) => $<HTMLCanvasElement>(q)
export const board = canvas('#board')
export const pressed = (e: Element, yes: boolean) => e.setAttribute('aria-pressed',String(yes))
export const put = (e: HTMLElement, text: string) => { if (text !== e.textContent) e.textContent = text }
export type Camera = Point & { scale: number }
export const transform = (g: Pen, cam: Camera) => { g.translate(cam.x,cam.y); g.scale(cam.scale,cam.scale) }
export const screen = (p: Point, cam: Camera) => ({ x: cam.x+p.x*cam.scale, y: cam.y+p.y*cam.scale })
export function point(e: PointerEvent, c: HTMLCanvasElement, cam: Camera) {
  const box = c.getBoundingClientRect()
  return { x: (e.clientX - box.left - cam.x) / cam.scale, y: (e.clientY - box.top - cam.y) / cam.scale }
}
export const cell = (p: Point) => ({ x: Math.floor(p.x), y: Math.floor(p.y) })
export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

let noteEnd = 0
export function toast(message: string) {
  put($('#note'), message)
  $('#note').hidden = !message
  clearTimeout(noteEnd)
  noteEnd = window.setTimeout(() => { $('#note').hidden = true }, 2600)
}

export function recall<T>(key: string, initial: T): T {
  try {
    const raw = localStorage.getItem('yard.1.'+key)
    return raw ? JSON.parse(raw) : initial
  } catch { return initial }
}
export function keep(key: string, data: unknown) {
  try { localStorage.setItem('yard.1.'+key,JSON.stringify(data)) }
  catch { toast('Browser storage is full. Changes last until you leave.') }
}

let audio: AudioContext | undefined, audible = recall('sound',true)
const tones = {
  place: [490,240,.075,.09], wire: [320,880,.14,.06], remove: [200,90,.085,.075],
  launch: [120,620,.31,.095], shot: [420,90,.09,.028], boom: [116,35,.29,.12],
  hit: [180,42,.14,.072], save: [680,820,.09,.044], win: [262,784,.56,.11], loss: [247,73,.63,.1]
}
export function sound(k: keyof typeof tones) {
  if (!audio || !audible || document.hidden) return
  const [from,to,life,gain] = tones[k], now = audio.currentTime
  const voice = audio.createOscillator(), amp = audio.createGain()
  voice.type = k === 'shot' || k === 'boom' || k === 'hit' ? 'triangle' : 'sine'
  voice.frequency.setValueAtTime(from,now); voice.frequency.exponentialRampToValueAtTime(to,now+life)
  amp.gain.setValueAtTime(.0001,now); amp.gain.exponentialRampToValueAtTime(gain,now+.009)
  amp.gain.exponentialRampToValueAtTime(.0001,now+life)
  voice.connect(amp); amp.connect(audio.destination)
  voice.start(now); voice.stop(now+life)
}
function arm() {
  if (!audible || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
function soundButton() {
  const b = button('#sound')
  b.innerHTML = icon(audible ? 'on' : 'off')
  b.title = audible ? 'Mute sound' : 'Turn on sound'
  pressed(b,audible)
}
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(i => {
  i.innerHTML = icon(i.dataset.icon as Parameters<typeof icon>[0])
})
soundButton()
$('#sound').onclick = () => {
  audible = !audible; keep('sound',audible)
  soundButton(); arm(); sound('save')
}
window.addEventListener('pointerdown',arm,{ capture: true })
window.addEventListener('keydown',arm,{ capture: true })
board.oncontextmenu = e => e.preventDefault()
