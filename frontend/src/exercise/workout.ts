import type { PosePoints } from '../pose'
import { RepTracker, type CalibrationCycle, type FormIssue, type Profile, type Rep, type Sample } from './engine'

export type Arm = 'left' | 'right'
export type Source = 'sensor' | 'camera'
export type StepType = { kind: 'exercise'; exerciseId: string } | { kind: 'rest' }
export type WorkoutStep = StepType & { id: number; amount: string }
export type PoseFrame = { t: number; points: PosePoints }
export type CameraForm = { upperArmTilt: number; torsoTilt: number; elbowBend: number }
export type CameraSample = Sample & CameraForm
export type LiveIssue = FormIssue | 'out-of-frame'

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
const angleDifference = (angle: number, reference: number) => Math.abs((((angle - reference) % 360 + 540) % 360) - 180)

export function measurePose({ t, points }: PoseFrame, exerciseId: string, arm: Arm): CameraSample | null {
  const [shoulder, elbow, wrist, hip] = joints[arm].map((index) => points[index])
  if (!shoulder || !elbow || !wrist || !hip) return null

  const upper = { x: elbow.x - shoulder.x, y: elbow.y - shoulder.y }
  const forearm = { x: wrist.x - elbow.x, y: wrist.y - elbow.y }
  const trunk = { x: hip.x - shoulder.x, y: hip.y - shoulder.y }
  const reach = { x: wrist.x - shoulder.x, y: wrist.y - shoulder.y }
  const degrees = 180 / Math.PI
  const direction = ({ x, y }: { x: number; y: number }) => Math.atan2(x, y) * degrees
  if ([trunk, upper, forearm].some(({ x, y }) => Math.hypot(x, y) < 1)) return null
  if (exerciseId !== 'bicep-curl' && Math.hypot(reach.x, reach.y) < 1) return null

  const torsoTilt = direction(trunk)
  const upperArmTilt = direction(upper) - torsoTilt
  const elbowBend = angleDifference(direction(upper), direction(forearm))
  return { t, angle: exerciseId === 'bicep-curl' ? elbowBend : Math.abs(direction(reach)), upperArmTilt, torsoTilt, elbowBend }
}

export function cameraFormIssues(sample: CameraSample, baseline: CameraForm, exerciseId: string): FormIssue[] {
  const issues: FormIssue[] = []
  if (angleDifference(sample.torsoTilt, baseline.torsoTilt) > 16) issues.push('torso-lean')
  if (exerciseId === 'bicep-curl') {
    if (angleDifference(sample.upperArmTilt, baseline.upperArmTilt) > 17) issues.push('elbow-drift')
  } else if (sample.elbowBend > Math.max(26, baseline.elbowBend + 15)) {
    issues.push('elbow-bend')
  }
  return issues
}

type RepWindow = { startT: number; endT: number }

function compareWindows(wrist: RepWindow, pose: RepWindow) {
  const overlap = Math.min(wrist.endT, pose.endT) - Math.max(wrist.startT, pose.startT)
  const shorter = Math.min(wrist.endT - wrist.startT, pose.endT - pose.startT)
  if (overlap > 0 && overlap >= shorter * 0.35) return 0
  return wrist.endT <= pose.endT ? -1 : 1
}

export function matchCalibration(wrist: CalibrationCycle[], pose: CalibrationCycle[]) {
  const matched = { sensor: [] as CalibrationCycle[], camera: [] as CalibrationCycle[] }
  let s = 0
  let c = 0
  while (s < wrist.length && c < pose.length) {
    const order = compareWindows(wrist[s], pose[c])
    if (order === 0) {
      matched.sensor.push(wrist[s])
      matched.camera.push(pose[c])
    }
    if (order <= 0) s++
    if (order >= 0) c++
  }
  return matched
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
      const order = compareWindows(wrist, pose)
      if (order === 0) {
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
      if (order < 0) sensor.shift()
      else camera.shift()
    }

    // A rep expires once even the longest rep on the other source could no longer overlap it.
    this.pending[source] = this.pending[source].filter((item) => item.endT >= rep.endT - 21000)
    return null
  }
}
