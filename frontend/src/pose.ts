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

// Each triplet is the keypoint before, at, and after the joint.
const angleJoints = [
  [5, 7, 9], // Left elbow
  [6, 8, 10], // Right elbow
  [11, 13, 15], // Left knee
  [12, 14, 16], // Right knee
]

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

export function drawPose(ctx: CanvasRenderingContext2D, keypoints: Keypoint[]) {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)

  const points = keypoints.map((point) => ((point.score ?? 0) >= 0.3 ? point : null))
  const jointRadius = Math.max(2, Math.min(width, height) * 0.007)

  ctx.strokeStyle = '#00ff88'
  ctx.lineWidth = jointRadius * 0.65
  ctx.beginPath()
  for (const [start, end] of connections) {
    const a = points[start]
    const b = points[end]
    if (!a || !b) continue

    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  }
  ctx.stroke()

  ctx.fillStyle = '#00ff88'
  ctx.beginPath()
  for (const point of points) {
    if (!point) continue

    ctx.moveTo(point.x + jointRadius, point.y)
    ctx.arc(point.x, point.y, jointRadius, 0, 2 * Math.PI)
  }
  ctx.fill()

  ctx.font = `${jointRadius * 5}px sans-serif`
  ctx.textBaseline = 'bottom'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#000'
  ctx.fillStyle = '#fff'
  for (const [start, vertex, end] of angleJoints) {
    const a = points[start]
    const joint = points[vertex]
    const b = points[end]
    if (!a || !joint || !b) continue

    const ax = a.x - joint.x
    const ay = a.y - joint.y
    const bx = b.x - joint.x
    const by = b.y - joint.y
    const radians = Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by)
    const label = `${Math.round(radians * 180 / Math.PI)}°`
    const x = joint.x + jointRadius * 2
    const y = joint.y - jointRadius
    ctx.strokeText(label, x, y)
    ctx.fillText(label, x, y)
  }
}
