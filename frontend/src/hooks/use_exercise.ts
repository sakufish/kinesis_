import { useCallback, useEffect, useRef, useState } from 'react'
import type { Sensors } from './use_sensor'
import { analyzeCalibration, calibrateRest, median, profileFromCycles, type ExerciseConfig, type Profile, type Sample } from '../exercise/engine'
import { cameraFormIssues, matchCalibration, measurePose, PairedRepTracker, type Arm, type CameraForm, type CameraSample,
  type LiveIssue, type PoseFrame, type ScoredRep, type SetResult, type Source } from '../exercise/workout'
import { startSetRecording } from '../exercise/recording'

export type SubscribePose = (listener: (frame: PoseFrame) => void) => () => void
type Phase = 'waiting' | 'prepare' | 'hold' | 'practice' | 'ready' | 'tracking' | 'retry' | 'interrupted' | 'finishing'
type Calibration = { sensor: Profile; camera: Profile; form: CameraForm }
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
const emptySamples = (): Record<Source, Sample[]> => ({ sensor: [], camera: [] })

export function useExercise({ sensors, subscribePose, stream, exercise, arm, stepId, target, onComplete }: Props) {
  const { status, subscribeMotion } = sensors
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
  const restPose = useRef<CameraSample[]>([])
  const restAngles = useRef<Record<Source, number> | null>(null)
  const practice = useRef(emptySamples())
  const lastSensorAngle = useRef<number | undefined>(undefined)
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

  const finish = useCallback(async () => {
    if (phaseRef.current === 'finishing') return
    go('finishing')
    const capture = recording.current
    recording.current = null
    const completedReps = scored.current
    // Leave the final rep and its coaching visible before advancing.
    const hold = completedReps.length >= target ? new Promise<void>((resolve) => window.setTimeout(resolve, 2200)) : undefined
    const [clip] = await Promise.all([capture?.stop() ?? null, hold])
    if (mounted.current) {
      onComplete({ stepId, exerciseId: exercise.id, name: exercise.name, target, reps: completedReps, recording: clip })
    }
  }, [exercise, go, onComplete, stepId, target])

  const receive = useCallback((source: Source, sample: Sample) => {
    if (sample.t < phaseStartedAt.current) return
    switch (phaseRef.current) {
      case 'hold':
        rest.current[source].push(sample)
        break
      case 'practice':
        practice.current[source].push(sample)
        break
      case 'tracking': {
        if (!tracker.current) return
        const before = tracker.current.counts[source]
        const rep = tracker.current.push(source, sample)
        if (tracker.current.counts[source] !== before) setCounts({ ...tracker.current.counts })
        if (!rep) return
        scored.current.push(rep)
        setReps([...scored.current])
        if (scored.current.length >= target) void finish()
        break
      }
    }
  }, [finish, target])

  useEffect(() => subscribeMotion((motion) => {
    const raw = motion[exercise.axis]
    const reference = lastSensorAngle.current ?? raw
    const angle = reference + ((((raw - reference) % 360) + 540) % 360 - 180)
    lastSensorAngle.current = angle
    receive('sensor', { t: motion.t, angle })
  }), [exercise.axis, receive, subscribeMotion])

  useEffect(() => subscribePose((frame) => {
    if (frame.t < phaseStartedAt.current) return
    const sample = measurePose(frame, exercise.id, arm)
    if (phaseRef.current === 'hold' && sample) restPose.current.push(sample)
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
      if (sample) sample.formIssues = issues
    }
    if (sample) receive('camera', sample)
  }), [arm, exercise.id, receive, subscribePose])

  const calibrate = useCallback(() => {
    if (!inputsReady) return
    void recording.current?.stop()
    recording.current = null
    rest.current = emptySamples()
    restPose.current = []
    restAngles.current = null
    practice.current = emptySamples()
    lastSensorAngle.current = undefined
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
        const wrist = analyzeCalibration(angles.sensor, practice.current.sensor, exercise)
        const pose = analyzeCalibration(angles.camera, practice.current.camera, exercise)
        const matched = matchCalibration(wrist.ok ? wrist.cycles : [], pose.ok ? pose.cycles : [])
        setPracticeReps(matched.sensor.length)
        if (wrist.ok && pose.ok && matched.sensor.length >= PRACTICE_TARGET) {
          const recent = restPose.current
          calibration.current = {
            sensor: profileFromCycles(angles.sensor, wrist.sign, matched.sensor),
            camera: profileFromCycles(angles.camera, pose.sign, matched.camera),
            form: {
              upperArmTilt: median(recent.map((sample) => sample.upperArmTilt)),
              torsoTilt: median(recent.map((sample) => sample.torsoTilt)),
              elbowBend: median(recent.map((sample) => sample.elbowBend)),
            },
          }
          go('ready')
          return
        }
        if (!left) {
          const advice = !wrist.ok ? `Wrist sensor: ${wrist.reason}` : !pose.ok ? `Camera: ${pose.reason}` : ''
          setProblem(`Both inputs detected ${matched.sensor.length} of ${PRACTICE_TARGET} practice reps. ${advice || 'Use your sensor arm, return to the starting position after each rep, and pause briefly.'}`)
          go('retry')
        }
        return
      }
      if (left) return

      if (phase === 'prepare') {
        go('hold')
      } else if (phase === 'hold') {
        const wrist = calibrateRest(rest.current.sensor)
        const pose = calibrateRest(rest.current.camera, 14)
        if (wrist.ok && pose.ok) {
          restAngles.current = { sensor: wrist.angle, camera: pose.angle }
          go('practice')
        } else {
          setProblem(!wrist.ok ? `Wrist sensor: ${wrist.reason}` : `Camera: ${pose.ok ? '' : pose.reason} ${exercise.cameraCue}`)
          go('retry')
        }
      } else if (phase === 'ready' && calibration.current && stream && inputsReady) {
        tracker.current = new PairedRepTracker(calibration.current.sensor, calibration.current.camera)
        recording.current = startSetRecording(stream)
        go('tracking')
      }
    }, 200)
    return () => window.clearInterval(interval)
  }, [exercise, go, inputsReady, phase, stream])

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
