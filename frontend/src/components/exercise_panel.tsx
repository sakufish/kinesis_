import { useEffect, useRef, useState } from 'react'
import type { Sensors } from '../hooks/use_sensor'
import { useExercise } from '../hooks/use_exercise'
import { EXERCISES } from '../exercise/exercises'
import type { ExerciseConfig } from '../exercise/engine'

function Session({ sensors, exercise }: { sensors: Sensors; exercise: ExerciseConfig }) {
  const { phase, profile, reps, message, progressRef, startCalibration, finishCalibration, startTracking, stopTracking } =
    useExercise(sensors, exercise)
  const barRef = useRef<HTMLProgressElement>(null)

  // Live progress bar: write straight to the element instead of re-rendering
  useEffect(() => {
    const id = setInterval(() => {
      if (barRef.current) barRef.current.value = Math.max(0, Math.min(1.2, progressRef.current)) * 100
    }, 100)
    return () => clearInterval(id)
  }, [progressRef])

  const last = reps[reps.length - 1]
  const average = reps.length ? Math.round(reps.reduce((sum, r) => sum + r.score, 0) / reps.length) : null
  const done = reps.length >= exercise.targetReps

  return (
    <div>
      <p role="status" aria-live="polite">{message || 'Press Calibrate to begin.'}</p>

      <div className="replay-controls">
        {phase === 'idle' && <button type="button" onClick={startCalibration}>Calibrate</button>}
        {phase === 'rest' && <button type="button" disabled>Hold still...</button>}
        {phase === 'reps' && <button type="button" onClick={finishCalibration}>Done</button>}
        {phase === 'ready' && (
          <>
            <button type="button" onClick={startTracking}>Start</button>
            <button type="button" onClick={startCalibration}>Recalibrate</button>
          </>
        )}
        {phase === 'tracking' && <button type="button" onClick={stopTracking}>Stop</button>}
      </div>

      {(phase === 'tracking' || reps.length > 0) && profile && (
        <>
          <p style={{ margin: '8px 0 4px', fontSize: 18, fontWeight: 'bold' }}>
            Reps: {reps.length} / {exercise.targetReps}{done ? ' ✓' : ''}
          </p>
          <progress ref={barRef} max={100} value={0} style={{ width: '100%' }} aria-label="Range of motion" />
          {last && (
            <p style={{ margin: '4px 0', fontSize: 16 }}>
              {last.cue} <small>(score {last.score})</small>
            </p>
          )}
          {average !== null && <p style={{ margin: '4px 0' }}>Average score: {average}</p>}
          <ol reversed style={{ margin: '4px 0', paddingLeft: 22 }}>
            {reps.slice(-5).reverse().map((r) => (
              <li key={r.index} value={r.index}>
                {r.score} · {Math.round(r.romPct)}% range · {r.durationS.toFixed(1)} s{r.flags.length ? ` · ${r.flags.join(', ')}` : ''}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

export default function ExercisePanel({ sensors }: { sensors: Sensors }) {
  const [exerciseId, setExerciseId] = useState(EXERCISES[0].id)
  const exercise = EXERCISES.find((e) => e.id === exerciseId) ?? EXERCISES[0]

  return (
    <section className="panel" aria-labelledby="exercise-heading">
      <h2 id="exercise-heading">Exercise</h2>
      <label>
        Exercise{' '}
        <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
          {EXERCISES.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
        </select>
      </label>
      {/* key = changing exercise starts a fresh session (and a fresh calibration) */}
      <Session key={exercise.id} sensors={sensors} exercise={exercise} />
    </section>
  )
}