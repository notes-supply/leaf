import { initEditor, openEditor, paintEditor, previews } from './editor'
import { battle, type Battle } from './fight'
import { startRange, paintBattle } from './range'
import { rivals } from './rivals'
import { type Plan } from './plan'

let game: Battle | undefined
function launch(d: Plan, enemy: number, bay: number) {
  game = battle(d,rivals[enemy].plan)
  startRange(game,enemy,bay,() => {
    const scar = game?.sides[0].scars[0]
    game = undefined
    openEditor(scar)
  },() => launch(d,enemy,bay))
}

initEditor(launch)
window.addEventListener('resize',() => { if (!game) previews() })
let last = performance.now()
function frame(now: number) {
  if (game) paintBattle(now-last)
  else paintEditor(now/1000)
  last = now
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
