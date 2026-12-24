import { gradeSevenSprites } from './grade-seven-sprites'
import { mountainSprites } from './mountain-sprites'
import { islandSize, project, sceneOrigin, scenePosition, sceneSize } from './projection'
import { sceneObjectBounds, type HomeSceneLayout, type HouseSceneStage, type SceneObject } from './scene'
import { starterPet } from './pet'
import { block, front, polygon, side, top, type Paint } from './sprite-paint'

const timber = ['#d4a56d', '#b67c49', '#875b43'] as const
const darkTimber = ['#a07957', '#855d40', '#65483b'] as const
const stone = ['#c1c9b6', '#9aa899', '#75877f'] as const
const foliage = ['#91b76f', '#588a5d', '#386950'] as const
const grassTop = ['#99be74', '#90b66a', '#87ad62'] as const

function pathTile(u: number, v: number) {
  return (u === 4 && v >= 5) || (v === 6 && u >= 3 && u <= 9)
    || (u === 8 && v >= 3 && v <= 6) || (u === 7 && v >= 7 && v <= 9)
}

function islandLayers(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  block(ctx, 0, 0, width, depth, -31, -26, ['#78837d', '#5f726e', '#4b6664'])
  block(ctx, 0, 0, width, depth, -26, -7, ['#ad8e67', '#9b7958', '#785d50'])
  block(ctx, 0, 0, width, depth, -7, 0, ['#90b76b', '#759d59', '#547b52'])
}

function soilDetails(ctx: CanvasRenderingContext2D, width: number, depth: number) {
  for (let u = 0; u < width; u++) {
    front(ctx, u + .19, depth, .28, -19, -15, u % 2 ? '#b88864' : '#846b55')
  }
  for (let v = 0; v < depth; v++) {
    side(ctx, width, v + .44, .30, -23, -19, v % 2 ? '#98765b' : '#685950')
  }
}

function grassDetails(ctx: CanvasRenderingContext2D, u: number, v: number, seed: number) {
  if (seed % 3 !== 0) return
  const [x, y] = project(u + .35, v + .42)
  ctx.fillStyle = '#648e54'
  ctx.fillRect(x, y - 3, 2, 4)
  ctx.fillRect(x + 2, y - 5, 2, 6)
  if (seed > 5) {
    ctx.fillStyle = seed > 9 ? '#fff2bf' : '#e6a78c'
    ctx.fillRect(x + 1, y - 7, 4, 3)
  }
}

function meadow(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, sceneSize.height)
  sky.addColorStop(0, '#9ac8ce')
  sky.addColorStop(0.55, '#d8e8d1')
  sky.addColorStop(1, '#eeeacb')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, sceneSize.width, sceneSize.height)
  ctx.fillStyle = '#edf4df'
  for (const [x, y, w] of [[29, 62, 58], [410, 172, 45], [14, 190, 46]]) {
    ctx.fillRect(x, y, w, 8)
    ctx.fillRect(x + 11, y - 5, w - 27, 6)
  }
  ctx.fillStyle = '#f8efbd'
  ctx.fillRect(406, 17, 23, 19)
  ctx.fillRect(402, 21, 31, 11)
  ctx.fillStyle = '#557d72'
  ctx.globalAlpha = 0.18
  ctx.beginPath()
  ctx.ellipse(244, 258, 158, 28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.save()
  ctx.translate(...sceneOrigin)
  islandLayers(ctx, islandSize, islandSize)
  for (let u = 0; u < islandSize; u++) {
    for (let v = 0; v < islandSize; v++) {
      const seed = (u * 71 + v * 43 + u * v * 3) % 13
      if (pathTile(u, v)) {
        top(ctx, u, v, 1, 1, 0, seed < 6 ? '#d9bd86' : '#d1b47d')
        top(ctx, u + 0.21, v + 0.24, 0.24, 0.19, 0, '#e3ca95')
        if (seed % 2) top(ctx, u + 0.59, v + 0.60, 0.17, 0.18, 0, '#bd9d6c')
      } else {
        top(ctx, u, v, 1, 1, 0, grassTop[seed < 4 ? 0 : seed < 9 ? 1 : 2])
        grassDetails(ctx, u, v, seed)
      }
    }
  }
  soilDetails(ctx, islandSize, islandSize)
  ctx.restore()
}

function mountain(ctx: CanvasRenderingContext2D, viewport: HomeSceneLayout['viewport']) {
  const { x, y, width, height, scaleX = 1, scaleY = 1 } = viewport
  const sky = ctx.createLinearGradient(0, y, 0, y + height / scaleY)
  sky.addColorStop(0, '#aec8d3')
  sky.addColorStop(1, '#eee9d2')
  ctx.fillStyle = sky
  ctx.fillRect(x, y, width / scaleX, height / scaleY)

  const rock = ['#9aaba2', '#aeb4a1', '#acaa98']
  const planks = ['#c89760', '#b98552', '#cc9c68', '#bc8c5d']
  const siteWidth = 16
  const siteDepth = 18
  ctx.save()
  ctx.translate(...sceneOrigin)
  islandLayers(ctx, siteWidth, siteDepth)
  for (let u = 0; u < siteWidth; u++) {
    for (let v = 0; v < siteDepth; v++) {
      const rocky = u + v < 5 && (u < 2 || v < 2)
      const path = v === 6 || v === 12 || (u === 4 && v >= 4 && v <= 8) || (u === 10 && v >= 6 && v <= 13)
      const woodenPath = path && !rocky
      const palette = rocky ? rock : grassTop
      top(ctx, u, v, 1, 1, 0, woodenPath ? '#936138' : palette[(u * 5 + v * 7) % 3]!)
      if (woodenPath) {
        for (let row = 0; row < 3; row++) {
          const across = v + row * .33
          const plank = planks[(u + v + row) % planks.length]!
          top(ctx, u + .025, across, .95, .30, .1, plank)
          top(ctx, u + .14 + row * .09, across + .08, .42, .024, .2, '#a57448')
        }
      } else if (!rocky) {
        grassDetails(ctx, u, v, (u * 71 + v * 43 + u * v * 3) % 13)
      }
    }
  }
  soilDetails(ctx, siteWidth, siteDepth)
  for (const [u, v, w, d, height] of [[0, 0, 2.3, 3, 33], [1.8, .5, 2, 1.7, 22], [.5, 2.5, 1.9, 2, 17]] as const) {
    block(ctx, u, v, w, d, 0, height, ['#c4c8b3', '#a3aa96', '#788b82'])
  }
  ctx.restore()
}

const gradeSevenTerrain = {
  river: { sky: ['#a1cbdc', '#eaf2dc'], grass: ['#a8c785', '#a0c186', '#98b978'] },
  forest: { sky: ['#a5ced1', '#eef0ce'], grass: ['#b2ce7d', '#a1c273', '#9ab967'] },
} as const

function gradeSevenGround(ctx: CanvasRenderingContext2D, viewport: HomeSceneLayout['viewport'],
  theme: keyof typeof gradeSevenTerrain, bridgePath: boolean) {
  const { x, y, width, height, scaleX = 1, scaleY = 1 } = viewport
  const { sky, grass } = gradeSevenTerrain[theme]
  const gradient = ctx.createLinearGradient(0, y, 0, y + height / scaleY)
  gradient.addColorStop(0, sky[0])
  gradient.addColorStop(1, sky[1])
  ctx.fillStyle = gradient
  ctx.fillRect(x, y, width / scaleX, height / scaleY)

  const siteWidth = 14
  const siteDepth = 18
  const river = theme === 'river'
  const water = ['#6bafc3', '#7ab9cb', '#8ec8d1'] as const
  const path = ['#d1b88e', '#d7be94', '#c5ae87'] as const
  ctx.save()
  ctx.translate(...sceneOrigin)
  islandLayers(ctx, siteWidth, siteDepth)
  for (let u = 0; u < siteWidth; u++) {
    for (let v = 0; v < siteDepth; v++) {
      const waterTile = river && (u === 7 || u === 8)
      const bridgeApproach = bridgePath && ((v === 8 && u >= 4) || (u === 9 && v === 7))
      const shopPath = (u === 10 && v >= 6 && v <= 14) || (v === 12 && (!river || u < 7))
      const pathTile = v === 6 || (u === 4 && v >= 4 && v <= 8) || bridgeApproach || shopPath
      const colors = waterTile ? water : pathTile ? path : grass
      top(ctx, u, v, 1, 1, 0, colors[(u * 5 + v * 7) % 3]!)
      if (waterTile && v % 2 === 0) top(ctx, u + .18, v + .2, .62, .1, 0, '#b6dbe0')
      if (!waterTile && !pathTile) grassDetails(ctx, u, v, (u * 71 + v * 43 + u * v * 3) % 13)
    }
  }
  soilDetails(ctx, siteWidth, siteDepth)
  if (river) {
    front(ctx, 7, siteDepth, 2, -7, 0, '#468fa4')
    front(ctx, 7.08, siteDepth, 1.84, -3, -1, '#73b5c5')
  }
  ctx.restore()
}

function calf(ctx: CanvasRenderingContext2D) {
  const pixels = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x * 3 - 22, y * 3 - 32, w * 3, h * 3)
  }
  ctx.fillStyle = '#405132'
  ctx.globalAlpha = .23
  ctx.beginPath()
  ctx.ellipse(0, 3, 17, 6, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  const cream = '#ffefd3'
  const shade = '#d7b79c'
  const brown = '#95654d'
  const dark = '#674736'
  pixels(shade, 4, 7, 2, 3)
  pixels(shade, 9, 7, 2, 3)
  pixels(dark, 4, 9, 2, 1)
  pixels(dark, 9, 9, 2, 1)
  pixels(shade, 1, 4, 2, 1)
  pixels(brown, 0, 5, 1, 2)
  pixels(shade, 2, 4, 10, 5)
  pixels(cream, 3, 3, 8, 4)
  pixels(cream, 2, 4, 10, 3)
  pixels(brown, 3, 3, 3, 3)
  pixels(brown, 4, 6, 2, 1)
  pixels(shade, 3, 8, 2, 3)
  pixels(shade, 8, 8, 2, 3)
  pixels(dark, 3, 10, 2, 1)
  pixels(dark, 8, 10, 2, 1)
  pixels('#d3b183', 9, 0, 1, 2)
  pixels('#d3b183', 14, 0, 1, 2)
  pixels(brown, 8, 2, 2, 2)
  pixels(brown, 14, 2, 2, 2)
  pixels(shade, 9, 2, 6, 6)
  pixels(cream, 10, 1, 4, 6)
  pixels(cream, 9, 2, 5, 3)
  pixels('#4e392d', 10, 3, 1, 1)
  pixels('#4e392d', 13, 3, 1, 1)
  pixels('#cc8978', 9, 5, 6, 3)
  pixels('#f2b59f', 9, 5, 6, 2)
  pixels('#995d56', 10, 6, 1, 1)
  pixels('#995d56', 13, 6, 1, 1)
}

function house(ctx: CanvasRenderingContext2D, variant: number) {
  const w = variant ? 3.12 : 2.65
  const d = variant ? 2.55 : 2.2
  const wall = variant === 2 ? stone : timber
  const roof = variant === 2 ? ['#7397a0', '#4b6d80', '#365665']
    : variant === 1 ? ['#d88c71', '#b76450', '#874f47'] : ['#ce9771', '#a86b4d', '#845345']
  const u = -w / 2
  const v = -d / 2
  const eave = 45 + 3 * variant
  const peak = eave + 23
  const outline = variant === 2 ? '#455e64' : '#694838'
  const base = { left: u - 0.18, right: -u + 0.18, back: v - 0.25, front: -v + 0.25 }
  top(ctx, u - 0.12, v - 0.12, w + 0.5, d + 0.52, 0, '#678d55')
  block(ctx, u - 0.06, v - 0.06, w + 0.12, d + 0.12, 0, 6, stone)
  block(ctx, u, v, w, d, 6, eave, wall)
  for (let z = 12; z < eave - 3; z += 6) {
    front(ctx, u, -v, w, z, z + 1, variant === 2 ? '#85968d' : '#a26d46')
    side(ctx, -u, v, d, z, z + 1, variant === 2 ? '#687f79' : '#79533d')
  }
  front(ctx, u + 0.1, -v, 0.13, 7, eave, outline)
  front(ctx, -u - 0.2, -v, 0.12, 7, eave, outline)
  side(ctx, -u, -v - 0.11, 0.11, 7, eave, outline)
  polygon(ctx, wall[1], [project(u, -v, eave), project(-u, -v, eave), project(0, -v, peak)])
  polygon(ctx, roof[0], [project(base.left, base.back, eave), project(0, base.back, peak), project(0, base.front, peak), project(base.left, base.front, eave)])
  polygon(ctx, roof[1], [project(0, base.back, peak), project(base.right, base.back, eave), project(base.right, base.front, eave), project(0, base.front, peak)])
  front(ctx, base.right - 0.15, base.front, 0.18, eave - 4, eave, roof[2])
  side(ctx, base.right, base.back, base.front - base.back, eave - 4, eave, roof[2])
  for (let r = 1; r <= 4; r++) {
    const x = base.right * r / 5
    const z = peak - (peak - eave) * r / 5
    side(ctx, x, base.back, base.front - base.back, z - 1, z, roof[2])
  }
  block(ctx, 0.62, v + 0.46, 0.36, 0.4, eave + 10, peak + 7, variant === 2 ? stone : ['#c6997e', '#a77360', '#7b564c'])
  block(ctx, 0.55, v + 0.39, 0.5, 0.54, peak + 7, peak + 10, darkTimber)
  front(ctx, -0.63, -v, 0.72, 6, 31, outline)
  front(ctx, -0.54, -v + 0.012, 0.54, 7, 29, variant === 2 ? '#57727a' : '#8b5e44')
  front(ctx, -0.15, -v + 0.015, 0.08, 16, 19, '#edcf81')
  front(ctx, 0.42, -v, 0.58, 19, 33, outline)
  front(ctx, 0.49, -v + 0.012, 0.44, 21, 31, '#f6d889')
  front(ctx, 0.68, -v + 0.018, 0.07, 21, 31, '#876348')
  side(ctx, -u + 0.01, -0.61, 1.05, 18, 34, outline)
  side(ctx, -u + 0.018, -0.53, 0.88, 20, 32, '#b2d5d0')
  side(ctx, -u + 0.019, -0.14, 0.10, 20, 32, '#647a75')
  block(ctx, -0.70, -v, 0.86, 0.4, 0, 5, stone)
}

function tree(ctx: CanvasRenderingContext2D, pine: boolean) {
  top(ctx, -0.78, -0.5, 1.65, 1.24, 0, '#6b9256')
  block(ctx, -0.17, -0.17, 0.34, 0.34, 0, 29, pine ? darkTimber : ['#e0dbad', '#b7a88a', '#877d65'])
  if (pine) {
    block(ctx, -0.85, -0.79, 1.7, 1.58, 13, 25, foliage)
    block(ctx, -0.65, -0.6, 1.3, 1.2, 25, 37, ['#96bf78', '#679863', '#427654'])
    block(ctx, -0.40, -0.39, 0.8, 0.78, 37, 49, ['#a8c982', '#79a36a', '#52805a'])
    block(ctx, -0.19, -0.18, 0.38, 0.36, 49, 56, ['#c0d892', '#8ab478', '#61905f'])
  } else {
    block(ctx, -0.65, -0.65, 1.3, 1.25, 22, 36, ['#abc87d', '#80a66a', '#547f58'])
    block(ctx, -0.82, -0.55, 0.62, 0.88, 29, 44, ['#b9ce88', '#8db370', '#6b975d'])
    block(ctx, -0.37, -0.56, 1.1, 1.16, 35, 50, ['#c7d68d', '#96b772', '#729b62'])
  }
}

function person(ctx: CanvasRenderingContext2D, fabric: readonly [string, string, string], scarf: string) {
  top(ctx, -0.46, -0.32, 0.94, 0.66, 0, '#708d58')
  block(ctx, -0.26, -0.22, 0.23, 0.44, 0, 9, darkTimber)
  block(ctx, 0.06, -0.22, 0.23, 0.44, 0, 9, darkTimber)
  block(ctx, -0.39, -0.25, 0.77, 0.48, 8, 19, fabric)
  block(ctx, -0.51, -0.17, 0.16, 0.34, 9, 17, ['#f3cd9d', '#dcab83', '#b7876e'])
  block(ctx, -0.29, -0.26, 0.58, 0.53, 18, 29, ['#f6d1a6', '#e6b68d', '#ba8c75'])
  block(ctx, -0.34, -0.32, 0.67, 0.64, 28, 32, darkTimber)
  front(ctx, -0.23, 0.275, 0.09, 23, 25, '#4c443f')
  front(ctx, 0.12, 0.275, 0.09, 23, 25, '#4c443f')
  front(ctx, -0.3, 0.254, 0.54, 16, 19, scarf)
}

function shopkeeper(ctx: CanvasRenderingContext2D) {
  person(ctx, ['#af8cb0', '#886b9d', '#68547a'], '#e8bd73')
}

function merchant(ctx: CanvasRenderingContext2D, theme: 'mountain' | 'river' | 'forest' = 'mountain') {
  top(ctx, -1.04, -0.74, 2.2, 1.44, 0, '#ae9967')
  if (theme === 'mountain') shopkeeper(ctx)
  for (const u of [-0.83, 0.70]) block(ctx, u, 0.36, 0.12, 0.13, 0, 41, darkTimber)
  block(ctx, -0.9, 0.28, 1.85, 0.45, 3, 14, timber)
  block(ctx, -0.70, 0.38, 0.3, 0.23, 14, 18, ['#ebcc79', '#c5a25e', '#987b54'])
  block(ctx, 0.39, 0.38, 0.33, 0.21, 14, 17, foliage)
  if (theme === 'forest') {
    for (let i = 0; i < 4; i++) {
      const board = i % 2 ? ['#95a476', '#74835d', '#536846'] as const : ['#87956b', '#6b7957', '#536846'] as const
      block(ctx, -1 + .5 * i, -.48, .5, 1.1, 40, 44, board)
    }
    block(ctx, -1, .48, 2, .12, 38, 41, darkTimber)
    return
  }
  const clothColors = theme === 'river'
    ? [['#88bacb', '#6798ae', '#48768e'], ['#f8e7bc', '#e0c997', '#baa17b']] as const
    : [['#cf8b72', '#ac695b', '#86594d'], ['#f8dda1', '#d8b87f', '#bc9b70']] as const
  for (let i = 0; i < 5; i++) {
    block(ctx, -0.99 + 0.4 * i, -0.42, 0.4, 0.98, 40, 44, clothColors[i % 2]!)
  }
}

function flowers(ctx: CanvasRenderingContext2D, warm: boolean) {
  block(ctx, -0.49, -0.47, 0.98, 0.94, 0, 7, ['#9b7554', '#bf8d67', '#93674e'])
  for (const [u, v, height] of [[-0.24, 0.05, 23], [0.20, -0.16, 26], [0.20, 0.22, 19]]) {
    block(ctx, u, v, 0.06, 0.06, 7, height, foliage)
    block(ctx, u - 0.105, v - 0.10, 0.28, 0.26, height - 2, height + 2,
      warm ? ['#f8d77d', '#e8ab58', '#c5854e'] : ['#bdd3fa', '#8a99d7', '#7079ba'])
    top(ctx, u, v, 0.09, 0.08, height + 2, warm ? '#ab754d' : '#f3e5b2')
  }
}

const sprites: Record<string, Paint> = {
  ...gradeSevenSprites,
  ...mountainSprites,
  'starter-calf': calf,
  [starterPet.assetId]: (ctx) => {
    ctx.scale(1.25, 1.25)
    const coat = ['#efad68', '#d17c41', '#a75436'] as const
    const cream = ['#fff0c9', '#ecd3a7', '#cdad83'] as const
    const paws = ['#805544', '#67483d', '#513d39'] as const
    top(ctx, -0.65, -0.36, 1.5, 0.82, 0, '#6f9556')
    block(ctx, -0.67, -0.19, 0.27, 0.31, 5, 15, cream)
    block(ctx, -0.48, -0.22, 0.43, 0.45, 4, 13, coat)
    block(ctx, -0.16, 0.15, 0.19, 0.23, 0, 6, paws)
    block(ctx, 0.35, 0.13, 0.19, 0.23, 0, 6, paws)
    block(ctx, -0.19, -0.25, 0.71, 0.56, 4, 12, coat)
    block(ctx, 0.32, -0.22, 0.49, 0.55, 8, 18, coat)
    block(ctx, 0.34, -0.17, 0.13, 0.15, 17, 24, coat)
    block(ctx, 0.68, 0.13, 0.13, 0.15, 17, 24, coat)
    front(ctx, 0.69, 0.284, 0.075, 19, 22, '#f4c0a4')
    block(ctx, 0.57, 0.30, 0.33, 0.20, 7, 13, cream)
    front(ctx, 0.79, 0.503, 0.12, 10, 12, '#503d37')
    front(ctx, 0.52, 0.332, 0.08, 14, 16, '#503d37')
  },
  cabin: (ctx) => house(ctx, 0),
  'expanded-cabin': (ctx) => house(ctx, 1),
  'stone-house': (ctx) => house(ctx, 2),
  pine: (ctx) => tree(ctx, true),
  birch: (ctx) => tree(ctx, false),
  guide: (ctx) => person(ctx, ['#91bcce', '#608ca9', '#496b87'], '#ebca83'),
  merchant,
  'river-merchant': (ctx) => merchant(ctx, 'river'),
  'forest-merchant': (ctx) => merchant(ctx, 'forest'),
  shopkeeper,
  keeper: (ctx) => person(ctx, ['#91b68b', '#64956e', '#53785c'], '#dba66d'),
  wood: (ctx) => block(ctx, -0.4, -0.32, 0.8, 0.64, 0, 10, ['#cea877', '#9e6a45', '#76543e']),
  stone: (ctx) => block(ctx, -0.37, -0.26, 0.70, 0.55, 0, 9, stone),
  bluebell: (ctx) => flowers(ctx, false),
  sunflower: (ctx) => flowers(ctx, true),
  lantern: (ctx) => {
    block(ctx, -0.22, -0.22, 0.44, 0.44, 0, 4, stone)
    block(ctx, -0.07, -0.07, 0.14, 0.14, 4, 30, darkTimber)
    block(ctx, -0.24, -0.23, 0.48, 0.46, 28, 38, ['#fff0ae', '#f5cf76', '#d5a660'])
    block(ctx, -0.30, -0.29, 0.6, 0.58, 38, 42, darkTimber)
  },
  fence: (ctx) => {
    block(ctx, -0.66, -0.12, 1.32, 0.24, 7, 13, timber)
    for (const u of [-0.65, 0, 0.55]) block(ctx, u, -0.17, 0.16, 0.34, 0, 19, darkTimber)
  },
  bench: (ctx) => {
    for (const u of [-0.57, 0.42]) block(ctx, u, -0.23, 0.14, 0.49, 0, 9, darkTimber)
    block(ctx, -0.66, -0.31, 1.35, 0.63, 8, 12, timber)
    block(ctx, -0.68, -0.40, 1.38, 0.14, 12, 25, timber)
  },
  banner: (ctx) => {
    block(ctx, -0.19, -0.19, 0.38, 0.38, 0, 3, stone)
    block(ctx, -0.35, -0.08, 0.12, 0.16, 3, 36, darkTimber)
    front(ctx, -0.23, 0.06, 0.9, 16, 34, '#648fbc')
    front(ctx, 0.14, 0.07, 0.13, 22, 30, '#f3db98')
    front(ctx, 0.02, 0.071, 0.38, 25, 28, '#f3db98')
  },
}

// Replace individual asset IDs with local PNG/WebP paths relative to public/.
export const homeAssetFiles: Readonly<Record<string, string>> = {}
const replacements = new Map<string, Promise<HTMLImageElement | undefined>>()

export function loadHomeAsset(id: string) {
  const path = homeAssetFiles[id]
  if (!path) return Promise.resolve(undefined)
  let request = replacements.get(id)
  if (!request) {
    request = new Promise((resolve) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => resolve(undefined)
      image.src = `${import.meta.env.BASE_URL}${path}`
    })
    replacements.set(id, request)
  }
  return request
}

export function drawHomeBackground(ctx: CanvasRenderingContext2D, layout: HomeSceneLayout, replacement?: HTMLImageElement, stage?: HouseSceneStage) {
  if (replacement && layout.background !== 'meadow') {
    const { x, y, width, height, scaleX = 1, scaleY = 1 } = layout.viewport
    ctx.drawImage(replacement, x, y, width / scaleX, height / scaleY)
  } else if (replacement) ctx.drawImage(replacement, 0, 0, sceneSize.width, sceneSize.height)
  else if (layout.background === 'mountain') mountain(ctx, layout.viewport)
  else if (layout.background === 'river' || layout.background === 'forest') {
    gradeSevenGround(ctx, layout.viewport, layout.background, !!stage?.bridgePath)
  }
  else meadow(ctx)
}

export function drawHomeObject(ctx: CanvasRenderingContext2D, object: SceneObject, replacement?: HTMLImageElement) {
  if (replacement) {
    const bounds = sceneObjectBounds(object)
    ctx.drawImage(replacement, bounds.x, bounds.y, object.width, object.height)
    return
  }
  const [x, y] = scenePosition(object.u, object.v)
  ctx.save()
  ctx.translate(x, y)
  if (object.scale) ctx.scale(object.scale, object.scale)
  if (object.assetId) {
    sprites[object.assetId]?.(ctx)
  } else if (object.emptyMarkerColor) {
    top(ctx, -.4, -.4, .8, .8, 1, '#f2da99')
    top(ctx, -.29, -.29, .58, .58, 2, object.emptyMarkerColor)
    top(ctx, -.19, -.045, .38, .09, 2.1, '#fff8de')
    top(ctx, -.045, -.19, .09, .38, 2.1, '#fff8de')
  } else {
    block(ctx, -0.43, -0.43, 0.86, 0.86, 0, 3, ['#eddfae', '#c0ab81', '#9b8969'])
    top(ctx, -0.25, -0.065, 0.5, 0.13, 3.01, '#6d765d')
    top(ctx, -0.065, -0.25, 0.13, 0.5, 3.01, '#6d765d')
  }
  ctx.restore()
}
