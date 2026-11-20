import type { ExerciseConfig } from '../exercise/engine'
import type { Arm, SetResult } from '../exercise/workout'
import { useExercise, type SubscribePose } from '../hooks/use_exercise'
import type { Sensors } from '../hooks/use_sensor'

type Props = {
  sensors: Sensors
  subscribePose: SubscribePose
  stream: MediaStream | null
  exercise: ExerciseConfig
  arm: Arm
  onArmChange: (arm: Arm) => void
  stepId: number
  target: number
  onComplete: (result: SetResult) => void
  onStart: () => void
}

export default function ExercisePanel({ onArmChange, onStart, ...props }: Props) {
  const { exercise, arm, stream, sensors, target } = props
  const { phase, message, reps, counts, calibrate, cancelCalibration, finishCalibration, start, finish } = useExercise(props)
  const readyInputs = sensors.status === 'connected' && stream !== null
  const last = reps.at(-1)
  const cameraCue = exercise.id === 'bicep-curl' ? 'Keep your upper arm still.' : 'Keep your torso upright.'

  return (
    <section className="panel" aria-labelledby="exercise-heading">
      <h2 id="exercise-heading">{exercise.name} · {target} reps</h2>
      {(phase === 'idle' || phase === 'interrupted') && (
        <label>
          Sensor wrist{' '}
          <select value={arm} onChange={(event) => onArmChange(event.target.value === 'left' ? 'left' : 'right')}>
            <option value="right">Right</option>
            <option value="left">Left</option>
          </select>
        </label>
      )}
      <p role="status">{message || (sensors.status !== 'connected'
        ? 'Connect the wrist sensor to calibrate.'
        : !stream ? 'Waiting for the webcam and MoveNet.'
        : exercise.id === 'bicep-curl'
          ? 'Turn sideways with the sensor arm facing the camera. Keep your shoulder, elbow, wrist and hip in view.'
          : 'Face the camera. Keep your shoulder, elbow, wrist and hip in view as you raise your arm.')}</p>

      <div className="replay-controls">
        {phase === 'idle' && <button type="button" disabled={!readyInputs} onClick={() => { onStart(); calibrate() }}>Calibrate both</button>}
        {phase === 'practice' && <button type="button" onClick={finishCalibration}>Done</button>}
        {phase === 'ready' && <button type="button" onClick={start}>Start set</button>}
        {(phase === 'hold' || phase === 'practice' || phase === 'ready') && (
          <button type="button" onClick={cancelCalibration}>Reset calibration</button>
        )}
        {phase === 'interrupted' && <button type="button" disabled={!readyInputs} onClick={calibrate}>Restart set</button>}
        {(phase === 'tracking' || phase === 'interrupted') && <button type="button" onClick={() => void finish()}>Finish set early</button>}
        {phase === 'idle' && <button type="button" onClick={() => void finish()}>Skip set</button>}
        {phase === 'finishing' && <span role="status">Preparing replay…</span>}
      </div>

      {(phase === 'tracking' || phase === 'interrupted' || reps.length > 0) && (
        <div className="set-progress">
          <label>Scored reps {reps.length} / {target}<progress value={reps.length} max={target} /></label>
          <p>Detected by wrist {counts.sensor} · MoveNet {counts.camera}</p>
          {last && (
            <p><strong>Latest rep {last.score}/100</strong> · Wrist {last.sensor.score} · MoveNet {last.camera.score}
              {last.sensor.flags.length > 0 && ` · ${last.sensor.cue}`}
              {(last.camera.formPct ?? 100) < 80 && ` · ${cameraCue}`}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
