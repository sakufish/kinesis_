import type { Keypoint } from '@tensorflow-models/pose-detection'
// The package's top-level bundle also imports its legacy BlazePose adapter.
import { load as loadMoveNet } from '@tensorflow-models/pose-detection/dist/movenet/detector.js'
import { SINGLEPOSE_LIGHTNING } from '@tensorflow-models/pose-detection/dist/movenet/constants.js'
import { SupportedModels } from '@tensorflow-models/pose-detection/dist/types.js'
import { getAdjacentPairs } from '@tensorflow-models/pose-detection/dist/util.js'
import { setBackend } from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-webgl'
import wasmUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simdWasmUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threadedWasmUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'

const connections = getAdjacentPairs(SupportedModels.MoveNet)

export const angleJoints = [
  { name: 'Left elbow', points: [5, 7, 9] },
  { name: 'Right elbow', points: [6, 8, 10] },
  { name: 'Left knee', points: [11, 13, 15] },
  { name: 'Right knee', points: [12, 14, 16] },
] as const

let backendReady: Promise<boolean> | undefined

async function initializeBackend() {
  if (await setBackend('webgl').catch(() => false)) return true

  const { setWasmPaths } = await import('@tensorflow/tfjs-backend-wasm')
  setWasmPaths({
    'tfjs-backend-wasm.wasm': wasmUrl,
    'tfjs-backend-wasm-simd.wasm': simdWasmUrl,
    'tfjs-backend-wasm-threaded-simd.wasm': threadedWasmUrl,
  })
  return setBackend('wasm')
}

export async function createPoseDetector() {
  backendReady ??= initializeBackend()
  if (!(await backendReady)) throw new Error('Could not initialize the MoveNet inference backend.')

  return loadMoveNet({
    modelType: SINGLEPOSE_LIGHTNING,
    modelUrl: `${import.meta.env.BASE_URL}movenet/model.json`,
    enableSmoothing: true,
  })
}

type Point = { x: number; y: number }
export type PosePoints = readonly (Point | null)[]

export function getMirroredPose(keypoints: Keypoint[], width: number): PosePoints {
  return keypoints.map(({ x, y, score }) => ((score ?? 0) >= 0.3 ? { x: width - x, y } : null))
}

function drawSkeleton(ctx: CanvasRenderingContext2D, points: PosePoints, radius: number, color: string) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.strokeStyle = color
  ctx.lineWidth = radius * 0.65
  ctx.beginPath()
  for (const [start, end] of connections) {
    const a = points[start]
    const b = points[end]
    if (!a || !b) continue

    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  }
  ctx.stroke()

  ctx.fillStyle = color
  ctx.beginPath()
  for (const point of points) {
    if (!point) continue

    ctx.moveTo(point.x + radius, point.y)
    ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI)
  }
  ctx.fill()
}

function fitSkeleton(points: PosePoints, width: number, height: number) {
  const visible = points.filter((point) => point !== null)
  if (visible.length === 0) return []

  const xs = visible.map((point) => point.x)
  const ys = visible.map((point) => point.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  const centerX = (left + right) / 2
  const centerY = (top + bottom) / 2
  const scale = Math.min((width - 28) / Math.max(1, right - left), (height - 28) / Math.max(1, bottom - top))

  return points.map((point) => point && {
    x: width / 2 + (point.x - centerX) * scale,
    y: height / 2 + (point.y - centerY) * scale,
  })
}

export function drawSkeletonPreview(ctx: CanvasRenderingContext2D, points: PosePoints) {
  const { width, height } = ctx.canvas
  drawSkeleton(ctx, fitSkeleton(points, width, height), 3, '#ff833a')
}

export function drawPose(ctx: CanvasRenderingContext2D, points: PosePoints) {
  const { width, height } = ctx.canvas
  const displayScale = Math.min(ctx.canvas.clientWidth / width, ctx.canvas.clientHeight / height) || 1
  const radius = Math.max(2 / displayScale, Math.min(width, height) * 0.007)
  const labelSize = Math.max(12 / displayScale, radius * 5)

  drawSkeleton(ctx, points, radius, '#ff833a')

  ctx.font = `${labelSize}px sans-serif`
  ctx.textBaseline = 'bottom'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#000'
  ctx.lineWidth = Math.max(2, radius * 0.65)
  ctx.fillStyle = '#fff'

  return angleJoints.map(({ points: [start, vertex, end] }) => {
    const a = points[start]
    const joint = points[vertex]
    const b = points[end]
    if (!a || !joint || !b) return null

    const ax = a.x - joint.x
    const ay = a.y - joint.y
    const bx = b.x - joint.x
    const by = b.y - joint.y
    if ((ax === 0 && ay === 0) || (bx === 0 && by === 0)) return null

    const radians = Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by)
    const angle = Math.round(radians * 180 / Math.PI)
    const label = `${angle}°`
    const x = joint.x + radius * 2
    const y = joint.y - radius
    ctx.strokeText(label, x, y)
    ctx.fillText(label, x, y)
    return angle
  })
}
