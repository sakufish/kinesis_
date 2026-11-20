import { useCallback, useEffect, useRef, useState } from 'react'
import type { Sensors } from './use_sensor'
import { analyzeCalibration, calibrateRest, profileFromCycles, type ExerciseConfig, type Profile, type Sample, type SensorAxis } from '../exercise/engine'
import { calibrateCameraForm, cameraFormIssues, matchCalibration, measurePose, PairedRepTracker, type Arm, type CameraForm, type CameraSample,
  type LiveIssue, type PoseFrame, type ScoredRep, type SetResult, type Source } from '../exercise/workout'
import { startSetRecording } from '../exercise/recording'

export type SubscribePose = (listener: (frame: PoseFrame) => void) => () => void
type Phase = 'waiting' | 'prepare' | 'hold' | 'practice' | 'ready' | 'tracking' | 'retry' | 'interrupted' | 'finishing'
type Calibration = { axis: SensorAxis; sensor: Profile; camera: Profile; form: CameraForm }
type CalibrationSamples = Record<SensorAxis, Sample[]> & { camera: CameraSample[] }
type SensorBaseline = { axis: SensorAxis; angle: number }
type Props = {
  sensors: Sensors
  subscribePose: SubscribePose
  stream: MediaStream | null
  exercise: ExerciseConfig
  arm: Arm
  stepId: number
  target: number
  onComplete: (result: SetResult) => void
}

const phaseSeconds: Partial<Record<Phase, number>> = { prepare: 3, hold: 3, practice: 30, ready: 3 }
const PRACTICE_TARGET = 3
const sensorAxes: Record<ExerciseConfig['axis'], readonly SensorAxis[]> = {
  pitch: ['pitch'], roll: ['roll'], auto: ['pitch', 'roll'],
}
const emptySamples = (): CalibrationSamples => ({ pitch: [], roll: [], camera: [] })

export function useExercise({ sensors, subscribePose, stream, exercise, arm, stepId, target, onComplete }: Props) {
  const { status, subscribeMotion } = sensors
  const axes = sensorAxes[exercise.axis]
  const inputsReady = status === 'connected' && stream !== null
  const [phase, setPhase] = useState<Phase>('waiting')
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [practiceReps, setPracticeReps] = useState(0)
  const [problem, setProblem] = useState('')
  const [reps, setReps] = useState<ScoredRep[]>([])
  const [counts, setCounts] = useState({ sensor: 0, camera: 0 })
  const [liveIssue, setLiveIssue] = useState<LiveIssue | null>(null)
  const phaseRef = useRef<Phase>('waiting')
  const phaseStartedAt = useRef(0)
  const mounted = useRef(false)
  const rest = useRef(emptySamples())
  const restAngles = useRef<{ sensor: SensorBaseline[]; camera: number } | null>(null)
  const practice = useRef(emptySamples())
  const lastSensorAngles = useRef<Partial<Record<SensorAxis, number>>>({})
  const calibration = useRef<Calibration | null>(null)
  const tracker = useRef<PairedRepTracker | null>(null)
  const recording = useRef<ReturnType<typeof startSetRecording> | null>(null)
  const scored = useRef<ScoredRep[]>([])
  const cue = useRef<{ candidate: LiveIssue | null; since: number; shown: LiveIssue | null }>({ candidate: null, since: 0, shown: null })

  const go = useCallback((next: Phase) => {
    phaseRef.current = next
    phaseStartedAt.current = performance.now()
    setSecondsLeft(phaseSeconds[next] ?? 0)
    setPhase(next)
  }, [])

  const finish = useCallback(async (immediate = false) => {
    if (phaseRef.current === 'finishing') return
    go('finishing')
    const capture = recording.current
    recording.current = null
    const completedReps = scored.current
    // Leave the final rep and its coaching visible before advancing.
    const hold = !immediate && completedReps.length >= target ? new Promise<void>((resolve) => window.setTimeout(resolve, 2200)) : undefined
    const [clip] = await Promise.all([capture?.stop() ?? null, hold])
    if (mounted.current) {
      onComplete({ stepId, exerciseId: exercise.id, name: exercise.name, target, reps: completedReps, recording: clip })
    }
  }, [exercise, go, onComplete, stepId, target])

  const receiveRep = useCallback((source: Source, sample: Sample) => {
    if (phaseRef.current !== 'tracking' || !tracker.current) return
    const before = tracker.current.counts[source]
    const rep = tracker.current.push(source, sample)
    if (tracker.current.counts[source] !== before) setCounts({ ...tracker.current.counts })
    if (!rep) return
    scored.current.push(rep)
    setReps([...scored.current])
    if (scored.current.length >= target) void finish()
  }, [finish, target])

  useEffect(() => subscribeMotion((motion) => {
    if (motion.t < phaseStartedAt.current) return
    for (const axis of axes) {
      const raw = motion[axis]
      const reference = lastSensorAngles.current[axis] ?? raw
      const angle = reference + ((((raw - reference) % 360) + 540) % 360 - 180)
      lastSensorAngles.current[axis] = angle
      const sample = { t: motion.t, angle }
      if (phaseRef.current === 'hold') rest.current[axis].push(sample)
      else if (phaseRef.current === 'practice') practice.current[axis].push(sample)
      else if (calibration.current?.axis === axis) receiveRep('sensor', sample)
    }
  }), [axes, receiveRep, subscribeMotion])

  useEffect(() => subscribePose((frame) => {
    if (frame.t < phaseStartedAt.current) return
    const sample = measurePose(frame, exercise.id, arm)
    if (phaseRef.current === 'hold' && sample) rest.current.camera.push(sample)
    else if (phaseRef.current === 'practice' && sample) practice.current.camera.push(sample)
    if (phaseRef.current === 'tracking' && calibration.current) {
      recording.current?.addFrame(frame)
      const issues = sample ? cameraFormIssues(sample, calibration.current.form, exercise.id) : []
      const issue = sample ? issues[0] ?? null : 'out-of-frame'
      if (issue !== cue.current.candidate) {
        cue.current.candidate = issue
        cue.current.since = frame.t
      } else if (issue !== cue.current.shown && frame.t - cue.current.since >= 450) {
        cue.current.shown = issue
        setLiveIssue(issue)
      }
      if (sample) receiveRep('camera', { ...sample, formIssues: issues })
    }
  }), [arm, exercise.id, receiveRep, subscribePose])

  const calibrate = useCallback(() => {
    if (!inputsReady) return
    void recording.current?.stop()
    recording.current = null
    rest.current = emptySamples()
    restAngles.current = null
    practice.current = emptySamples()
    lastSensorAngles.current = {}
    calibration.current = null
    scored.current = []
    cue.current = { candidate: null, since: 0, shown: null }
    setReps([])
    setCounts({ sensor: 0, camera: 0 })
    setPracticeReps(0)
    setProblem('')
    setLiveIssue(null)
    go('prepare')
  }, [go, inputsReady])

  useEffect(() => {
    const current = phaseRef.current
    if (inputsReady) {
      if (current === 'waiting') calibrate()
      return
    }
    const missing = status === 'connected' ? 'Webcam lost.' : 'Wrist sensor disconnected.'
    if (current === 'prepare' || current === 'hold' || current === 'practice' || current === 'ready') {
      go('retry')
      setProblem(`${missing} Reconnect, then retry calibration.`)
    } else if (current === 'tracking') {
      void recording.current?.stop()
      go('interrupted')
      setProblem(`${missing} Finish with the reps collected so far, or reconnect and restart this set.`)
    }
  }, [calibrate, go, inputsReady, status])

  useEffect(() => {
    const duration = phaseSeconds[phase]
    if (!duration) return
    const interval = window.setInterval(() => {
      if (phase !== phaseRef.current) return
      const left = Math.max(0, Math.ceil(duration - (performance.now() - phaseStartedAt.current) / 1000))
      setSecondsLeft(left)

      if (phase === 'practice' && restAngles.current) {
        const angles = restAngles.current
        const pose = analyzeCalibration(angles.camera, practice.current.camera, exercise.cameraMinRomDeg ?? exercise.minRomDeg)
        const wristChecks = angles.sensor.map(({ axis, angle }) => ({ axis, angle,
          result: analyzeCalibration(angle, practice.current[axis], exercise.minRomDeg),
        }))
        const matches = wristChecks.flatMap(({ axis, angle, result }) => {
          if (!result.ok || !pose.ok) return []
          const matched = matchCalibration(result.cycles, pose.cycles)
          const range = matched.sensor.reduce((sum, cycle) => sum + cycle.peak, 0)
          return [{ axis, angle, sign: result.sign, matched, range }]
        })
        matches.sort((a, b) => b.matched.sensor.length - a.matched.sensor.length || b.range - a.range)
        const best = matches[0]
        const matchedReps = best?.matched.sensor.length ?? 0
        setPracticeReps(matchedReps)
        if (best && pose.ok && matchedReps >= PRACTICE_TARGET) {
          const { matched } = best
          calibration.current = {
            axis: best.axis,
            sensor: profileFromCycles(best.angle, best.sign, matched.sensor),
            camera: profileFromCycles(angles.camera, pose.sign, matched.camera),
            form: calibrateCameraForm(exercise.id, rest.current.camera, practice.current.camera, matched.camera),
          }
          go('ready')
          return
        }
        if (!left) {
          const wrist = wristChecks[0]?.result
          const advice = !pose.ok ? `Camera: ${pose.reason}`
            : exercise.axis === 'auto' ? 'Keep the sensor flat against your thigh and pause briefly after standing up.'
            : wrist && !wrist.ok ? `Wrist sensor: ${wrist.reason}`
            : 'Use your sensor arm, return to the starting position after each rep, and pause briefly.'
          setProblem(`Both inputs detected ${matchedReps} of ${PRACTICE_TARGET} practice reps. ${advice}`)
          go('retry')
        }
        return
      }
      if (left) return

      if (phase === 'prepare') {
        go('hold')
      } else if (phase === 'hold') {
        const wrists = axes.map((axis) => ({ axis, result: calibrateRest(rest.current[axis]) }))
        const sensor = wrists.flatMap(({ axis, result }) => result.ok ? [{ axis, angle: result.angle }] : [])
        const pose = calibrateRest(rest.current.camera, 14)
        if (sensor.length && pose.ok) {
          restAngles.current = { sensor, camera: pose.angle }
          go('practice')
        } else {
          const wrist = wrists[0].result
          setProblem(!pose.ok ? `Camera: ${pose.reason} ${exercise.cameraCue}`
            : `Wrist sensor: ${wrist.ok ? 'Hold still and try again.' : wrist.reason}`)
          go('retry')
        }
      } else if (phase === 'ready' && calibration.current && stream && inputsReady) {
        tracker.current = new PairedRepTracker(calibration.current.sensor, calibration.current.camera)
        recording.current = startSetRecording(stream)
        go('tracking')
      }
    }, 200)
    return () => window.clearInterval(interval)
  }, [axes, exercise, go, inputsReady, phase, stream])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void recording.current?.stop()
      recording.current = null
    }
  }, [])

  return { phase, secondsLeft, practiceReps, practiceTarget: PRACTICE_TARGET, problem, reps, counts, liveIssue, inputsReady, calibrate, finish }
}
