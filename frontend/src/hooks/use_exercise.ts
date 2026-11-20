import { useCallback, useEffect, useRef, useState } from 'react'
import type { Sensors } from './use_sensor'
import { buildProfile, type ExerciseConfig, type Profile, type Sample } from '../exercise/engine'
import { formInRange, measurePose, PairedRepTracker, type Arm, type PoseFrame, type ScoredRep, type SetResult, type Source } from '../exercise/workout'
import { startSetRecording } from '../exercise/recording'

export type SubscribePose = (listener: (frame: PoseFrame) => void) => () => void
type Phase = 'idle' | 'hold' | 'practice' | 'ready' | 'tracking' | 'interrupted' | 'finishing'
type Calibration = { sensor: Profile; camera: Profile; formBaseline: number }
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

const REST_MS = 3000
const samplesBySource = (): Record<Source, Sample[]> => ({ sensor: [], camera: [] })

export function useExercise({ sensors, subscribePose, stream, exercise, arm, stepId, target, onComplete }: Props) {
  const { status, subscribeMotion } = sensors
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState('')
  const [reps, setReps] = useState<ScoredRep[]>([])
  const [counts, setCounts] = useState({ sensor: 0, camera: 0 })
  const phaseRef = useRef<Phase>('idle')
  const mounted = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const phaseStartedAt = useRef(0)
  const rest = useRef(samplesBySource())
  const practice = useRef(samplesBySource())
  const restForm = useRef<number[]>([])
  const lastSensorAngle = useRef<number | undefined>(undefined)
  const calibration = useRef<Calibration | null>(null)
  const tracker = useRef<PairedRepTracker | null>(null)
  const recording = useRef<ReturnType<typeof startSetRecording> | null>(null)
  const scored = useRef<ScoredRep[]>([])

  const go = useCallback((next: Phase) => {
    phaseRef.current = next
    phaseStartedAt.current = performance.now()
    setPhase(next)
  }, [])

  const finish = useCallback(async () => {
    if (phaseRef.current === 'finishing') return
    window.clearTimeout(timer.current)
    go('finishing')
    const capture = recording.current
    recording.current = null
    const completedReps = scored.current
    const clip = capture ? await capture.stop() : null
    if (mounted.current) {
      onComplete({ stepId, exerciseId: exercise.id, name: exercise.name, target, reps: completedReps, recording: clip })
    }
  }, [exercise, go, onComplete, stepId, target])

  const receive = useCallback((source: Source, sample: Sample, formAngle?: number) => {
    if (sample.t < phaseStartedAt.current) return
    const current = phaseRef.current
    if (current === 'hold') {
      rest.current[source].push(sample)
      if (formAngle !== undefined) restForm.current.push(formAngle)
    } else if (current === 'practice') {
      practice.current[source].push(sample)
    } else if (current === 'tracking' && tracker.current && calibration.current) {
      if (formAngle !== undefined) sample.formGood = formInRange(formAngle, calibration.current.formBaseline)
      const before = tracker.current.counts[source]
      const rep = tracker.current.push(source, sample)
      if (tracker.current.counts[source] !== before) setCounts({ ...tracker.current.counts })
      if (!rep) return
      scored.current.push(rep)
      setReps([...scored.current])
      if (scored.current.length >= target) void finish()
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
    if (phaseRef.current === 'tracking') recording.current?.addFrame(frame)
    const sample = measurePose(frame, exercise.id, arm)
    if (sample) receive('camera', sample, sample.formAngle)
  }), [arm, exercise.id, receive, subscribePose])

  useEffect(() => {
    if (status === 'connected' && stream) return
    const missing = status === 'connected' ? 'Webcam lost.' : 'Wrist sensor disconnected.'
    const current = phaseRef.current
    if (current === 'hold' || current === 'practice' || current === 'ready') {
      window.clearTimeout(timer.current)
      calibration.current = null
      go('idle')
      setMessage(`${missing} Reconnect and calibrate again.`)
    } else if (current === 'tracking') {
      void recording.current?.stop()
      go('interrupted')
      setMessage(`${missing} Finish with the reps collected so far, or reconnect and restart this set.`)
    }
  }, [go, status, stream])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(timer.current)
      void recording.current?.stop()
      recording.current = null
    }
  }, [])

  function calibrate() {
    if (status !== 'connected' || !stream) return
    window.clearTimeout(timer.current)
    void recording.current?.stop()
    recording.current = null
    rest.current = samplesBySource()
    practice.current = samplesBySource()
    restForm.current = []
    lastSensorAngle.current = undefined
    calibration.current = null
    scored.current = []
    setReps([])
    setCounts({ sensor: 0, camera: 0 })
    setMessage('Hold your arm still in the starting position for 3 seconds.')
    go('hold')
    timer.current = window.setTimeout(() => {
      setMessage(exercise.calibrationCue.replace('then press Done.', 'pause at the starting position, then press Done.'))
      go('practice')
    }, REST_MS)
  }

  function cancelCalibration() {
    window.clearTimeout(timer.current)
    calibration.current = null
    setMessage('')
    go('idle')
  }

  function finishCalibration() {
    const sensor = buildProfile(rest.current.sensor, practice.current.sensor, exercise)
    const camera = buildProfile(rest.current.camera, practice.current.camera, exercise, 14)
    if (!sensor.ok || !camera.ok) {
      const issues = []
      if (!sensor.ok) issues.push(`Wrist sensor — ${sensor.reason}`)
      if (!camera.ok) {
        const reason = rest.current.camera.length < 5 || practice.current.camera.length < 10
          ? 'Keep your sensor-side shoulder, elbow, wrist and hip visible throughout calibration.'
          : camera.reason
        issues.push(`MoveNet — ${reason}`)
      }
      setMessage(issues.join(' '))
      go('idle')
      return
    }

    const form = [...restForm.current].sort((a, b) => a - b)
    calibration.current = { sensor: sensor.profile, camera: camera.profile, formBaseline: form[Math.floor(form.length / 2)] }
    setMessage('Both inputs calibrated. Return to the starting position and press Start set.')
    go('ready')
  }

  function start() {
    const profiles = calibration.current
    if (!profiles || !stream || status !== 'connected') return
    tracker.current = new PairedRepTracker(profiles.sensor, profiles.camera)
    recording.current = startSetRecording(stream)
    setMessage('Reps count when both the wrist sensor and MoveNet detect the movement.')
    go('tracking')
  }

  return { phase, message, reps, counts, calibrate, cancelCalibration, finishCalibration, start, finish }
}
