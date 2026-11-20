import { useEffect } from 'react'
import { formTip, repStrengths, repTips, techniqueTips, type CoachingTip } from '../exercise/coaching'
import type { ExerciseConfig } from '../exercise/engine'
import type { Arm, SetResult } from '../exercise/workout'
import { useExercise, type SubscribePose } from '../hooks/use_exercise'
import type { Sensors } from '../hooks/use_sensor'
import { WorkoutCountdown, WristSelect } from './workout_controls'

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
  registerStop: (stop: () => void) => () => void
}

function CoachingPanel({ live, tips, strengths, technique }: {
  live?: CoachingTip; tips: CoachingTip[]; strengths: CoachingTip[]; technique: CoachingTip
}) {
  const correction = live ?? tips[0]
  const primary = correction ?? strengths[0] ?? technique
  const more = (correction ? tips : strengths).filter((tip) => tip.title !== primary.title).slice(0, 2)

  return (
    <div className={`coaching${correction ? ' coaching-correction' : ''}`} role="status" aria-atomic="true">
      <span className="coaching-label">{live ? 'Fix this now' : correction ? 'For your next rep' : strengths.length ? 'What went well' : 'Technique'}</span>
      <strong>{primary.title}</strong>
      <p>{primary.detail}</p>
      {more.length > 0 && (
        <ul>{more.map((tip) => <li key={tip.title}>{tip.title}</li>)}</ul>
      )}
      {correction && strengths.length > 0 && (
        <p className="coaching-strength"><b>What went well</b> · {strengths.map((tip) => tip.title).join(' · ')}</p>
      )}
    </div>
  )
}

export default function ExercisePanel({ onArmChange, registerStop, ...props }: Props) {
  const { exercise, arm, stream, sensors, target } = props
  const { phase, secondsLeft, practiceReps, practiceTarget, problem, reps, counts, liveIssue, inputsReady, calibrate, finish } = useExercise(props)
  useEffect(() => registerStop(() => { void finish(true) }), [finish, registerStop])
  const last = reps.at(-1)
  const tips = last ? repTips(last, exercise.id) : []
  const strengths = last ? repStrengths(last, exercise.id) : []
  const setup = phase === 'prepare' || phase === 'hold' || phase === 'practice' || phase === 'ready'
  const retry = phase === 'retry' || phase === 'interrupted'
  const showReps = phase === 'tracking' || phase === 'interrupted' || reps.length > 0
  const complete = phase === 'finishing' && reps.length >= target

  return (
    <section className="panel session-panel" aria-labelledby="exercise-heading">
      <h2 id="exercise-heading">{exercise.name}<span> · {target} {target === 1 ? 'rep' : 'reps'}</span></h2>

      {phase === 'waiting' && <p role="status">{sensors.status !== 'connected'
        ? 'Connect the wrist sensor to continue.' : !stream ? 'Waiting for the webcam and MoveNet.' : 'Getting ready…'}</p>}

      {phase === 'prepare' && (
        <div className="session-stage">
          <div role="status"><h3>Get into position</h3><p>{exercise.cameraCue}</p></div>
          <WorkoutCountdown seconds={secondsLeft} label="Calibration begins in" />
        </div>
      )}
      {phase === 'hold' && (
        <div className="session-stage">
          <div role="status"><h3>Calibrating both inputs</h3><p>Hold still at the starting position.</p></div>
          <WorkoutCountdown seconds={secondsLeft} label="Hold for" />
        </div>
      )}
      {phase === 'practice' && (
        <div className="session-stage">
          <div role="status"><h3>Do {practiceTarget} practice reps</h3><p>{exercise.calibrationCue}</p></div>
          <div className="practice-progress">
            <span>{practiceReps} / {practiceTarget} matched</span>
            <small>{secondsLeft}s left</small>
          </div>
          <progress aria-label="Practice reps matched" value={practiceReps} max={practiceTarget} />
        </div>
      )}
      {phase === 'ready' && (
        <div className="session-stage">
          <div role="status"><h3>Both inputs calibrated</h3><p>Return to the starting position. Your set starts automatically.</p></div>
          <WorkoutCountdown seconds={secondsLeft} label="Set begins in" />
        </div>
      )}
      {retry && (
        <div className="coaching coaching-correction" role="alert">
          <strong>{phase === 'retry' ? 'Calibration needs another try' : 'Set interrupted'}</strong>
          <p>{problem}</p>
        </div>
      )}
      {phase === 'finishing' && <p className="set-finish" role="status">{complete ? 'Set complete' : 'Saving set…'}</p>}

      {showReps && (
        <div className="set-progress">
          <label className="rep-meter">
            {phase === 'tracking' && <span className="set-go">Go</span>}
            <span className="rep-tally"><strong>{reps.length}</strong> / {target} reps</span>
            <progress aria-label="Scored reps" value={reps.length} max={target} />
          </label>
          {last && <p className="set-score"><strong>Last rep {last.score}/100</strong> · Wrist {last.sensor.score} · MoveNet {last.camera.score}</p>}
          {phase !== 'interrupted' && <CoachingPanel live={phase === 'tracking' && liveIssue ? formTip(liveIssue, exercise.id) : undefined}
            tips={tips} strengths={strengths} technique={techniqueTips[exercise.id]} />}
          {phase === 'tracking' && <p className="set-inputs">Detected by wrist {counts.sensor} · MoveNet {counts.camera}</p>}
        </div>
      )}

      {retry && <WristSelect arm={arm} onChange={onArmChange} />}
      {phase !== 'finishing' && (
        <div className="replay-controls">
          {(setup || retry || (phase === 'tracking' && reps.length === 0)) && (
            <button type="button" disabled={!inputsReady} onClick={calibrate}>
              {phase === 'retry' ? 'Retry calibration' : phase === 'interrupted' ? 'Restart set' : 'Recalibrate'}
            </button>
          )}
          <button type="button" onClick={() => void finish()}>{showReps ? 'Finish set early' : 'Skip set'}</button>
        </div>
      )}
    </section>
  )
}
