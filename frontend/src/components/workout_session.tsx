import { useCallback, useEffect, useRef, useState } from 'react'
import ExercisePanel from './exercise_panel'
import SensorPanel from './sensor_panel'
import WorkoutCamera from './workout_camera'
import { WorkoutOverview } from './workout_setup'
import { EXERCISES } from '../exercise/exercises'
import type { Arm, PoseFrame, SetResult, WorkoutStep } from '../exercise/workout'
import { useSensors } from '../hooks/use_sensor'
import type { SubscribePose } from '../hooks/use_exercise'

function RestStep({ seconds, onDone }: { seconds: number; onDone: () => void }) {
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
    <section className="panel" aria-labelledby="rest-heading">
      <h2 id="rest-heading">Rest</h2>
      <p><time dateTime={`PT${remaining}S`}>{remaining} {remaining === 1 ? 'second' : 'seconds'}</time> remaining</p>
      <button type="button" onClick={onDone}>Skip rest</button>
    </section>
  )
}

type Props = { steps: WorkoutStep[]; onEdit: () => void; onComplete: (sets: SetResult[]) => void }

export default function WorkoutSession({ steps, onEdit, onComplete }: Props) {
  const sensors = useSensors()
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [index, setIndex] = useState(0)
  const [arm, setArm] = useState<Arm>('right')
  const [started, setStarted] = useState(false)
  const nextIndex = useRef(0)
  const results = useRef<SetResult[]>([])
  const listeners = useRef(new Set<(frame: PoseFrame) => void>())

  const subscribePose: SubscribePose = useCallback((listener) => {
    listeners.current.add(listener)
    return () => { listeners.current.delete(listener) }
  }, [])

  const publishPose = useCallback((frame: PoseFrame) => {
    listeners.current.forEach((listener) => listener(frame))
  }, [])

  const advance = useCallback((set?: SetResult) => {
    if (nextIndex.current !== index) return
    if (set) results.current.push(set)
    const next = index + 1
    nextIndex.current = next
    if (next === steps.length) onComplete(results.current)
    else setIndex(next)
  }, [index, onComplete, steps.length])

  const step = steps[index]
  const exercise = step.kind === 'exercise' ? EXERCISES.find((item) => item.id === step.exerciseId) : undefined

  return (
    <main className="layout">
      <WorkoutCamera onFrame={publishPose} onStream={setStream} />
      <div className="workout-controls">
        <WorkoutOverview steps={steps} currentId={step.id} onEdit={index === 0 && !started ? onEdit : undefined} />
        {step.kind === 'rest' ? <RestStep key={step.id} seconds={Number(step.amount)} onDone={advance} /> : exercise && (
          <ExercisePanel key={step.id} sensors={sensors} subscribePose={subscribePose} stream={stream}
            exercise={exercise} arm={arm} onArmChange={setArm} stepId={step.id} target={Number(step.amount)}
            onComplete={advance} onStart={() => setStarted(true)} />
        )}
        <SensorPanel sensors={sensors} />
      </div>
    </main>
  )
}
