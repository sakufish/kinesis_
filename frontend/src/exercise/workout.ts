import type { PosePoints } from '../pose'
import { RepTracker, type Profile, type Rep, type Sample } from './engine'

export type Arm = 'left' | 'right'
export type Source = 'sensor' | 'camera'
export type StepType = { kind: 'exercise'; exerciseId: string } | { kind: 'rest' }
export type WorkoutStep = StepType & { id: number; amount: string }
export type PoseFrame = { t: number; points: PosePoints }
export type CameraSample = Sample & { formAngle: number }

export type ScoredRep = {
  sensor: Rep
  camera: Rep
  score: number
  startT: number
  endT: number
}

export type SetRecording = { video: Blob | null; startedAt: number; frames: PoseFrame[] }
export type SetResult = {
  stepId: number
  exerciseId: string
  name: string
  target: number
  reps: ScoredRep[]
  recording: SetRecording | null
}

const joints = { left: [5, 7, 9, 11], right: [6, 8, 10, 12] } as const

export function measurePose({ t, points }: PoseFrame, exerciseId: string, arm: Arm): CameraSample | null {
  const [shoulder, elbow, wrist, hip] = joints[arm].map((index) => points[index])
  if (!shoulder || !elbow || !wrist || !hip) return null

  const upper = { x: elbow.x - shoulder.x, y: elbow.y - shoulder.y }
  const forearm = { x: wrist.x - elbow.x, y: wrist.y - elbow.y }
  const trunk = { x: hip.x - shoulder.x, y: hip.y - shoulder.y }
  const reach = { x: wrist.x - shoulder.x, y: wrist.y - shoulder.y }
  const degrees = 180 / Math.PI
  const direction = ({ x, y }: { x: number; y: number }) => Math.atan2(x, y) * degrees
  const distance = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

  if (Math.hypot(trunk.x, trunk.y) < 1 || Math.hypot(upper.x, upper.y) < 1) return null
  if (exerciseId === 'bicep-curl') {
    if (Math.hypot(forearm.x, forearm.y) < 1) return null
    return { t, angle: distance(direction(upper), direction(forearm)), formAngle: direction(upper) - direction(trunk) }
  }

  if (Math.hypot(reach.x, reach.y) < 1) return null
  return { t, angle: Math.abs(direction(reach)), formAngle: direction(trunk) }
}

export function formInRange(angle: number, baseline: number) {
  // Both readings use the same image projection and the same arm throughout the set.
  return Math.abs(((angle - baseline) % 360 + 540) % 360 - 180) <= 20
}

export class PairedRepTracker {
  private trackers: Record<Source, RepTracker>
  private pending: Record<Source, Rep[]> = { sensor: [], camera: [] }
  private lastSeen: Record<Source, number> = { sensor: 0, camera: 0 }
  readonly counts = { sensor: 0, camera: 0 }

  constructor(sensor: Profile, camera: Profile) {
    this.trackers = { sensor: new RepTracker(sensor), camera: new RepTracker(camera) }
  }

  push(source: Source, sample: Sample): ScoredRep | null {
    if (sample.t <= this.lastSeen[source]) return null
    if (this.lastSeen[source] && sample.t - this.lastSeen[source] > 700) this.trackers[source].interrupt()
    this.lastSeen[source] = sample.t
    const rep = this.trackers[source].push(sample)
    if (!rep) return null

    this.counts[source]++
    this.pending[source].push(rep)
    const { sensor, camera } = this.pending
    while (sensor.length && camera.length) {
      const wrist = sensor[0]
      const pose = camera[0]
      const overlap = Math.min(wrist.endT, pose.endT) - Math.max(wrist.startT, pose.startT)
      const shorter = Math.min(wrist.endT - wrist.startT, pose.endT - pose.startT)
      if (overlap > 0 && overlap >= shorter * 0.35) {
        sensor.shift()
        camera.shift()
        return {
          sensor: wrist,
          camera: pose,
          score: (wrist.score + pose.score) / 2,
          startT: Math.min(wrist.startT, pose.startT),
          endT: Math.max(wrist.endT, pose.endT),
        }
      }
      if (wrist.endT <= pose.endT) sensor.shift()
      else camera.shift()
    }

    // A rep expires once even the longest rep on the other source could no longer overlap it.
    this.pending[source] = this.pending[source].filter((item) => item.endT >= rep.endT - 21000)
    return null
  }
}
