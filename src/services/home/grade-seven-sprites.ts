import { block, front, top, type Paint } from './sprite-paint'

const deck = ['#ba8956', '#936138', '#6d4930'] as const

function riverBridge(ctx: CanvasRenderingContext2D) {
  const left = -1.685
  const right = 1.685
  const back = -.49
  const near = .49
  const width = right - left
  const depth = near - back
  for (const v of [back + .08, near - .21]) {
    for (const u of [-1.065, 1.015]) block(ctx, u, v, .22, .21, 0, 8, deck)
  }
  block(ctx, left - .42, back, .43, depth, 0, 4, deck)
  block(ctx, right, back, .36, depth, 0, 4, deck)
  block(ctx, left, back, width, depth, 4, 8, deck)
  for (let u = left; u < right; u += .24) {
    top(ctx, u, back, Math.min(.22, right - u), depth, 8, '#c79762')
  }
  for (const v of [back, near - .12]) {
    for (const u of [left, -.715, .425, right - .13]) block(ctx, u, v, .13, .14, 8, 18, deck)
    front(ctx, left, v + .12, width, 15, 18, '#81563b')
    top(ctx, left, v, width, .14, 18, '#c29462')
  }
}

function riverBoat(ctx: CanvasRenderingContext2D) {
  block(ctx, -.27, -.48, .54, .96, 0, 3, deck)
  block(ctx, -.29, -.48, .1, .96, 3, 7, deck)
  block(ctx, .19, -.48, .1, .96, 3, 7, deck)
  block(ctx, -.19, -.54, .38, .14, 3, 7, deck)
  block(ctx, -.19, .4, .38, .14, 3, 7, deck)
  top(ctx, -.18, -.13, .36, .16, 6, '#d5ac78')
}

function forestPorch(ctx: CanvasRenderingContext2D) {
  const colors = ['#c99a67', '#bd8957', '#d2a270'] as const
  block(ctx, -1.95, -.55, 3.9, 1.1, 0, 3, deck)
  colors.forEach((color, row) => top(ctx, -1.94, -.54 + row * .36, 3.88, .34, 3, color))
}

function forestGardenPath(ctx: CanvasRenderingContext2D) {
  top(ctx, -2, -1.45, 4, 2.9, 1, '#c9b889')
  for (const [u, v, width] of [[-1.7, .9, .3], [-1.4, -.1, .4], [-.5, .58, .3], [.1, -.65, .3], [.9, .12, .38], [1.6, .75, .24]]) {
    top(ctx, u, v, width, .23, 1.1, '#deca9e')
  }
}

function duck(ctx: CanvasRenderingContext2D) {
  ctx.scale(.75, .75)
  ctx.fillStyle = 'rgba(64, 81, 50, .23)'
  ctx.beginPath()
  ctx.ellipse(0, 3, 17, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  const pixels = (color: string, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x * 3 - 24, y * 3 - 31, width * 3, height * 3)
  }
  const shade = '#c89534'
  const yellow = '#f2c853'
  const light = '#ffe287'
  const orange = '#ed9439'
  pixels(orange, 5, 9, 3, 2)
  pixels(orange, 9, 9, 3, 2)
  pixels(shade, 1, 6, 2, 2)
  pixels(shade, 3, 6, 9, 4)
  pixels(shade, 2, 7, 1, 2)
  pixels(yellow, 1, 5, 2, 2)
  pixels(yellow, 3, 5, 8, 4)
  pixels(light, 4, 5, 5, 1)
  pixels(shade, 9, 2, 5, 5)
  pixels(yellow, 8, 1, 5, 5)
  pixels(light, 9, 0, 4, 1)
  pixels(light, 8, 1, 4, 1)
  pixels('#51402a', 11, 2, 1, 1)
  pixels('#b86b30', 13, 4, 4, 1)
  pixels(orange, 13, 3, 4, 1)
}

export const gradeSevenSprites: Record<string, Paint> = {
  'river-bridge': riverBridge,
  'river-boat': riverBoat,
  'forest-porch': forestPorch,
  'forest-garden-path': forestGardenPath,
  'starter-duck': duck,
}
