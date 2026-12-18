import { project, type Point } from './projection'

export type Paint = (ctx: CanvasRenderingContext2D) => void

export function polygon(ctx: CanvasRenderingContext2D, color: string, points: Point[]) {
  ctx.fillStyle = color
  ctx.beginPath()
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.closePath()
  ctx.fill()
}

export function top(ctx: CanvasRenderingContext2D, u: number, v: number, w: number, d: number, z: number, color: string) {
  polygon(ctx, color, [project(u, v, z), project(u + w, v, z), project(u + w, v + d, z), project(u, v + d, z)])
}

export function front(ctx: CanvasRenderingContext2D, u: number, v: number, w: number, low: number, high: number, color: string) {
  polygon(ctx, color, [project(u, v, low), project(u + w, v, low), project(u + w, v, high), project(u, v, high)])
}

export function side(ctx: CanvasRenderingContext2D, u: number, v: number, d: number, low: number, high: number, color: string) {
  polygon(ctx, color, [project(u, v, low), project(u, v + d, low), project(u, v + d, high), project(u, v, high)])
}

export function block(ctx: CanvasRenderingContext2D, u: number, v: number, w: number, d: number, low: number, high: number, colors: readonly [string, string, string]) {
  front(ctx, u, v + d, w, low, high, colors[1])
  side(ctx, u + w, v, d, low, high, colors[2])
  top(ctx, u, v, w, d, high, colors[0])
}
