import { project } from './projection'
import { block, front, polygon, side, top, type Paint } from './sprite-paint'

const deckWood = ['#ba8956', '#936138', '#6d4930'] as const
const plankColors = ['#c89760', '#b98552', '#cc9c68', '#bc8c5d'] as const

function woodenDeck(ctx: CanvasRenderingContext2D, u: number, v: number, width: number, depth: number, height: number) {
  block(ctx, u, v, width, depth, 0, height, deckWood)
  for (let row = 0; row * .32 < depth; row++) {
    const y = row * .32
    const length = Math.min(.30, depth - y)
    for (let x = 0, plank = 0; x < width; plank++) {
      const span = Math.min(plank === 0 && row % 2 ? .66 : 1.31, width - x)
      top(ctx, u + x, v + y, Math.max(.01, span - .025), length, height, plankColors[(row + plank * 2) % plankColors.length]!)
      if (span > .3 && length > .14) top(ctx, u + x + .13, v + y + .08, span * .53, .021, height + .01, '#a57448')
      x += span
    }
  }
}

function twoStoreyHouse(ctx: CanvasRenderingContext2D) {
  const u = -1.65
  const v = -1.35
  const width = 3.3
  const depth = 2.7
  const frontEdge = v + depth
  const sideEdge = u + width
  const facade = (offset: number, span: number, low: number, high: number, color: string) =>
    front(ctx, u + offset, frontEdge, span, low, high, color)
  const sideWall = (offset: number, span: number, low: number, high: number, color: string) =>
    side(ctx, sideEdge, v + offset, span, low, high, color)

  block(ctx, u, v, width, depth, 0, 58, ['#cca473', '#c09260', '#9a714b'])
  facade(0, width, 0, 30, '#b78755')
  sideWall(0, depth, 0, 30, '#89603d')
  for (let z = 6; z < 56; z += 6) {
    facade(0, width, z, z + .7, '#9e6e43')
    sideWall(0, depth, z, z + .7, '#754e32')
  }
  facade(0, .13, 0, 58, '#734c33')
  facade(width - .15, .15, 0, 58, '#734c33')
  sideWall(depth - .14, .14, 0, 58, '#64452f')
  facade(0, width, 29, 34, '#785238')
  sideWall(0, depth, 29, 34, '#63432e')
  facade(.37, .75, 1, 23, '#574838')
  facade(.47, .55, 2, 21, '#856449')
  for (const [left, bottom] of [[1.85, 13], [.44, 40], [1.83, 40]] as const) {
    facade(left, .72, bottom, bottom + 12, '#5a5142')
    facade(left + .12, .48, bottom + 2, bottom + 10, '#f1d78f')
    facade(left + .33, .06, bottom + 2, bottom + 10, '#8c724c')
  }
  for (const bottom of [13, 40]) {
    sideWall(.55, 1.13, bottom, bottom + 11, '#4c554b')
    sideWall(.69, .84, bottom + 2, bottom + 9, '#afd2ca')
    sideWall(1.08, .06, bottom + 2, bottom + 9, '#61756a')
  }
  woodenDeck(ctx, u + .25, frontEdge, .96, .37, 4)
  const back = v - .22
  const edge = frontEdge + .27
  polygon(ctx, '#92745a', [project(u, frontEdge, 58), project(sideEdge, frontEdge, 58), project(0, frontEdge, 80)])
  polygon(ctx, '#b87c53', [project(u - .24, back, 58), project(0, back, 81), project(0, edge, 81), project(u - .24, edge, 58)])
  polygon(ctx, '#8b563b', [project(0, back, 81), project(sideEdge + .24, back, 58), project(sideEdge + .24, edge, 58), project(0, edge, 81)])
  polygon(ctx, '#603e2d', [project(0, edge, 81), project(sideEdge + .24, edge, 58), project(sideEdge + .24, edge, 55), project(0, edge, 78)])
}

function watchtower(ctx: CanvasRenderingContext2D, height: number) {
  block(ctx, -.4, -.4, .8, .8, 0, height, deckWood)
  top(ctx, -.5, -.5, 1, 1, height + 1, '#805436')
  front(ctx, -.16, .401, .32, height - 18, height - 10, '#ebc57c')
}

function courtyardGate(ctx: CanvasRenderingContext2D) {
  block(ctx, -1.01, -.28, .41, .56, 0, 28, deckWood)
  block(ctx, .60, -.28, .41, .56, 0, 28, deckWood)
  polygon(ctx, '#9c6b44', [
    project(-1.01, .28, 26), project(-.5, .28, 26), project(-.3, .28, 31), project(.4, .28, 31),
    project(.6, .28, 26), project(1.01, .28, 26), project(1.01, .28, 36), project(-1.01, .28, 36),
  ])
  top(ctx, -1.01, -.33, 2.02, .61, 36, '#bf9263')
}

export const mountainSprites: Record<string, Paint> = {
  'mountain-two-storey': twoStoreyHouse,
  'mountain-veranda': (ctx) => woodenDeck(ctx, -2, -1.05, 4, 2.1, 4),
  'mountain-stairs': (ctx) => {
    for (let step = 0; step < 3; step++) woodenDeck(ctx, -.75, -.63 + step * .42, 1.5, .42, 3 - step)
  },
  'mountain-courtyard': (ctx) => woodenDeck(ctx, -2.3, -1.025, 4.6, 2.05, 1),
  'mountain-courtyard-post': (ctx) => block(ctx, -.13, -.155, .26, .31, 0, 10, deckWood),
  'mountain-watchtower-west': (ctx) => watchtower(ctx, 37),
  'mountain-watchtower-east': (ctx) => watchtower(ctx, 46),
  'mountain-courtyard-gate': courtyardGate,
}
