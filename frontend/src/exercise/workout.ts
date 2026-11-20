import type { PosePoints } from '../pose'
import { median, RepTracker, type CalibrationCycle, type ExerciseId, type FormIssue, type Profile, type Rep, type Sample } from './engine'

export type Arm = 'left' | 'right'
export type Source = 'sensor' | 'camera'
export type StepType = { kind: 'exercise'; exerciseId: ExerciseId } | { kind: 'rest' }
export type WorkoutStep = StepType & { id: number; amount: string }
export type PoseFrame = { t: number; points: PosePoints }
export type CameraForm = { torsoTilt: number; torsoTolerance: number; upperArmTilt: number; elbowBendLimit: number }
export type CameraSample = Sample & { torsoTilt: number; upperArmTilt?: number; elbowBend?: number }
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
  exerciseId: ExerciseId
  name: string
  target: number
  reps: ScoredRep[]
  recording: SetRecording | null
}

export type WorkoutResult = { sets: SetResult[]; stoppedAtBpm: number | null }

type Point = NonNullable<PosePoints[number]>
const vector = (from: Point, to: Point) => ({ x: to.x - from.x, y: to.y - from.y })
const validVector = ({ x, y }: Point) => Math.hypot(x, y) >= 1
const direction = ({ x, y }: Point) => Math.atan2(x, y) * 180 / Math.PI
const angleDifference = (angle: number, reference: number) => Math.abs((((angle - reference) % 360 + 540) % 360) - 180)

export function measurePose({ t, points }: PoseFrame, exerciseId: ExerciseId, arm: Arm): CameraSample | null {
  const side = arm === 'left' ? 0 : 1
  const shoulder = points[5 + side]
  const hip = points[11 + side]
  if (!shoulder || !hip) return null
  const trunk = vector(shoulder, hip)
  if (!validVector(trunk)) return null
  const torsoTilt = direction(trunk)

  if (exerciseId === 'squat') {
    const knee = points[13 + side]
    const ankle = points[15 + side]
    if (!knee || !ankle) return null
    const thigh = vector(hip, knee)
    const shin = vector(knee, ankle)
    if (!validVector(thigh) || !validVector(shin)) return null
    return { t, angle: angleDifference(direction(thigh), direction(shin)), torsoTilt }
  }

  const elbow = points[7 + side]
  const wrist = points[9 + side]
  if (!elbow || !wrist) return null
  const upper = vector(shoulder, elbow)
  const forearm = vector(elbow, wrist)
  const reach = vector(shoulder, wrist)
  if (!validVector(upper) || !validVector(forearm) || (exerciseId === 'arm-rainbow' && !validVector(reach))) return null
  const upperArmTilt = direction(upper) - torsoTilt
  const elbowBend = angleDifference(direction(upper), direction(forearm))
  return { t, angle: exerciseId === 'bicep-curl' ? elbowBend : Math.abs(direction(reach)), upperArmTilt, torsoTilt, elbowBend }
}

function upperPracticeRange(values: number[]) {
  values.sort((a, b) => a - b)
  return values[Math.floor((values.length - 1) * 0.9)] ?? 0
}

export function calibrateCameraForm(
  exerciseId: ExerciseId, rest: CameraSample[], practice: CameraSample[], cycles: CalibrationCycle[],
): CameraForm {
  const torsoTilt = median(rest.map((sample) => sample.torsoTilt))
  const matched = practice.filter((sample) => cycles.some(({ startT, endT }) => sample.t >= startT && sample.t <= endT))
  // A squat naturally tilts the torso, and a rainbow can retain a bend the whole time.
  // Compare against the demonstrated movement, with room for pose-estimation noise.
  const torsoTolerance = exerciseId === 'squat'
    ? Math.max(28, upperPracticeRange(matched.map((sample) => angleDifference(sample.torsoTilt, torsoTilt))) + 17)
    : 16
  const elbowBendLimit = exerciseId === 'arm-rainbow'
    ? Math.max(35, upperPracticeRange([...rest, ...matched].map((sample) => sample.elbowBend ?? 0)) + 20)
    : Infinity
  return { torsoTilt, torsoTolerance, elbowBendLimit, upperArmTilt: median(rest.map((sample) => sample.upperArmTilt ?? 0)) }
}

export function cameraFormIssues(sample: CameraSample, baseline: CameraForm, exerciseId: ExerciseId): FormIssue[] {
  const issues: FormIssue[] = []
  if (angleDifference(sample.torsoTilt, baseline.torsoTilt) > baseline.torsoTolerance) issues.push('torso-lean')
  if (exerciseId === 'bicep-curl' && sample.upperArmTilt !== undefined && angleDifference(sample.upperArmTilt, baseline.upperArmTilt) > 17) {
    issues.push('elbow-drift')
  }
  if (exerciseId === 'arm-rainbow' && (sample.elbowBend ?? 0) > baseline.elbowBendLimit) {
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
