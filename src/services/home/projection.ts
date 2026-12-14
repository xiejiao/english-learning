export type Point = readonly [x: number, y: number]

export const sceneSize = { width: 480, height: 302 }
// Frame the playable area, leaving room for the roof and the pet's nameplate.
export const homeViewport = { x: 104, y: 29, width: 272, height: 232 }
export const sceneOrigin: Point = [240, 54]
export const islandSize = 11

// The two ground axes have equal scale; height is drawn vertically.
export function project(u: number, v: number, height = 0): Point {
  return [(u - v) * 18, (u + v) * 9 - height]
}

export function scenePosition(u: number, v: number): Point {
  const [x, y] = project(u, v)
  return [sceneOrigin[0] + x, sceneOrigin[1] + y]
}
