import { useCallback, useEffect, useRef, useState } from 'react'
import ExercisePanel from './exercise_panel'
import HeartRateAlert from './heart_rate_alert'
import SensorPanel from './sensor_panel'
import WorkoutCamera from './workout_camera'
import { WorkoutCountdown, WristSelect } from './workout_controls'
import { WorkoutOverview } from './workout_setup'
import { EXERCISES } from '../exercise/exercises'
import type { Arm, PoseFrame, SetResult, WorkoutResult, WorkoutStep } from '../exercise/workout'
import type { Vitals } from '../bluetooth/sensor'
import { useSensors } from '../hooks/use_sensor'
import type { SubscribePose } from '../hooks/use_exercise'
import wordmark from '../assets/kinesis/KinesisText.png'

const HEART_RATE_STOP_BPM = 200

function RestStep({ seconds, next, onDone }: { seconds: number; next?: string; onDone: () => void }) {
  const [remaining, setRemaining] = useState(seconds)

  useEffect(() => {
    const deadline = performance.now() + seconds * 1000
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
      setRemaining(left)
      if (left === 0) {
        window.clearInterval(timer)
        onDone()
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [onDone, seconds])

  return (
    <section className="panel session-panel rest-panel" aria-labelledby="rest-heading">
      <h2 id="rest-heading">Rest</h2>
      <div className="session-stage">
        <p role="status">{next ? <>Up next <strong>{next}</strong></> : 'Workout results are next.'}</p>
        <WorkoutCountdown seconds={remaining} duration={seconds} label="Rest remaining" />
        <progress aria-label="Rest time remaining" value={remaining} max={seconds} />
      </div>
      <div className="replay-controls"><button type="button" onClick={onDone}>Skip rest</button></div>
    </section>
  )
}

type Props = { steps: WorkoutStep[]; onEdit: () => void; onComplete: (result: WorkoutResult) => void }

export default function WorkoutSession({ steps, onEdit, onComplete }: Props) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [index, setIndex] = useState(0)
  const [arm, setArm] = useState<Arm>('right')
  const [started, setStarted] = useState(false)
  const [stoppedAtBpm, setStoppedAtBpm] = useState<number | null>(null)
  const stopReading = useRef<number | null>(null)
  const nextIndex = useRef(0)
  const results = useRef<SetResult[]>([])
  const completed = useRef(false)
  const activeSet = useRef<{ index: number; stop: () => void } | null>(null)
  const listeners = useRef(new Set<(frame: PoseFrame) => void>())

  const completeWorkout = useCallback(() => {
    if (completed.current) return
    completed.current = true
    onComplete({ sets: results.current, stoppedAtBpm: stopReading.current })
  }, [onComplete])

  const checkHeartRate = useCallback(({ bpm }: Vitals) => {
    if (bpm === null || bpm < HEART_RATE_STOP_BPM || completed.current || stopReading.current !== null) return
    stopReading.current = bpm
    setStoppedAtBpm(bpm)
    const set = activeSet.current
    if (set?.index === nextIndex.current) set.stop()
    else completeWorkout()
  }, [completeWorkout])

  const sensors = useSensors(checkHeartRate)
  const bpm = sensors.vitals?.bpm ?? 0
  const beatDuration = sensors.status === 'connected' && bpm > 0 && stoppedAtBpm === null ? `${60 / bpm}s` : undefined

  const registerStop = useCallback((stop: () => void) => {
    const set = { index, stop }
    activeSet.current = set
    return () => { if (activeSet.current === set) activeSet.current = null }
  }, [index])

  const subscribePose: SubscribePose = useCallback((listener) => {
    listeners.current.add(listener)
    return () => { listeners.current.delete(listener) }
  }, [])

  const publishPose = useCallback((frame: PoseFrame) => {
    listeners.current.forEach((listener) => listener(frame))
  }, [])

  const advance = useCallback((set?: SetResult) => {
    if (completed.current || nextIndex.current !== index) return
    if (set) results.current.push(set)
    const next = index + 1
    nextIndex.current = next
    if (stopReading.current !== null || next === steps.length) completeWorkout()
    else setIndex(next)
  }, [completeWorkout, index, steps.length])

  const step = steps[index]
  const exercise = step.kind === 'exercise' ? EXERCISES.find((item) => item.id === step.exerciseId) : undefined
  const nextStep = steps[index + 1]
  const nextExercise = nextStep?.kind === 'exercise' ? EXERCISES.find((item) => item.id === nextStep.exerciseId) : undefined
  const nextAmount = Number(nextStep?.amount)
  const nextLabel = nextStep?.kind === 'rest'
    ? `Rest · ${nextAmount}s`
    : nextExercise && `${nextExercise.name} · ${nextAmount} ${nextAmount === 1 ? 'rep' : 'reps'}`

  return (
    <main className={stoppedAtBpm === null ? 'workout-screen' : 'workout-results'}>
      <header className="workout-masthead">
        <div>
          <img className="wordmark" src={wordmark} alt="Kinesis" />
          <h1 className={beatDuration ? 'solo-heading-pulse' : undefined} style={{ animationDuration: beatDuration }}>
            {stoppedAtBpm === null ? 'Solo workout' : 'Workout results'}
          </h1>
        </div>
        {stoppedAtBpm === null && <span className="workout-step-indicator">Step {index + 1} of {steps.length}</span>}
      </header>
      {stoppedAtBpm !== null && <HeartRateAlert bpm={stoppedAtBpm} />}
      {stoppedAtBpm !== null && <p role="status">Saving your results…</p>}
      <div className="layout" hidden={stoppedAtBpm !== null}>
        {stoppedAtBpm === null && <WorkoutCamera onFrame={publishPose} onStream={setStream} />}
        <div className="workout-focus">
          {!started ? (
            <section className="panel session-panel" aria-labelledby="start-heading">
              <h2 id="start-heading">Ready to work out?</h2>
              <WristSelect arm={arm} onChange={setArm} />
              <p role="status">{sensors.status !== 'connected' ? 'Connect the wrist sensor to start.' : !stream
                ? 'Waiting for the webcam and MoveNet.' : 'Start when ready. The workout guides you through each set and rest break.'}</p>
              <button className="start-workout" type="button" disabled={sensors.status !== 'connected' || !stream}
                onClick={() => setStarted(true)}>Start workout</button>
            </section>
          ) : step.kind === 'rest' ? <RestStep key={step.id} seconds={Number(step.amount)} next={nextLabel} onDone={advance} /> : exercise && (
            <ExercisePanel key={step.id} sensors={sensors} subscribePose={subscribePose} stream={stream}
              exercise={exercise} arm={arm} onArmChange={setArm} stepId={step.id} target={Number(step.amount)}
              onComplete={advance} registerStop={registerStop} />
          )}
        </div>
        <aside className="workout-controls" aria-label="Workout plan and sensors">
          <WorkoutOverview steps={steps} currentId={step.id} onEdit={started ? undefined : onEdit} />
          <SensorPanel sensors={sensors} />
        </aside>
      </div>
    </main>
  )
}
