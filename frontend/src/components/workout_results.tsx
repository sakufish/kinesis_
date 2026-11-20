import { useState } from 'react'
import type { ScoredRep, SetResult, WorkoutResult } from '../exercise/workout'
import { repStrengths, repTips } from '../exercise/coaching'
import RepReplay from './rep_replay'
import HeartRateAlert from './heart_rate_alert'
import wordmark from '../assets/kinesis/KinesisText.png'
import homeIcon from '../assets/kinesis/home.png'

function scoreText(total: number, count: number) {
  return count ? `${Math.round(total / count * 10) / 10}/100` : 'No scored reps'
}

export default function WorkoutResults({ result, onEdit }: { result: WorkoutResult; onEdit: () => void }) {
  const { sets, stoppedAtBpm } = result
  const [replay, setReplay] = useState<{ set: SetResult; rep: ScoredRep; number: number } | null>(null)
  const exercises = new Map<string, { name: string; sum: number; reps: number; sets: number }>()
  const breakdown = sets.map((set) => {
    const sum = set.reps.reduce((total, rep) => total + rep.score, 0)
    const entry = exercises.get(set.exerciseId) ?? { name: set.name, sum: 0, reps: 0, sets: 0 }
    entry.sum += sum
    entry.reps += set.reps.length
    entry.sets++
    exercises.set(set.exerciseId, entry)
    const canReplay = !!set.recording && (set.recording.video !== null || set.recording.frames.length > 0)
    return { set, canReplay, number: entry.sets, score: scoreText(sum, set.reps.length) }
  })
  const overall = [...exercises.values()].reduce((total, exercise) => ({
    sum: total.sum + exercise.sum,
    reps: total.reps + exercise.reps,
  }), { sum: 0, reps: 0 })

  return (
    <main className="workout-results">
      <header className="workout-masthead">
        <div><img className="wordmark" src={wordmark} alt="Kinesis" /><h1>Workout results</h1></div>
        <button className="back-button" type="button" onClick={onEdit}><img src={homeIcon} alt="" />Back to plan</button>
      </header>
      {stoppedAtBpm !== null && <HeartRateAlert bpm={stoppedAtBpm} />}
      <section className="panel overall-results" aria-labelledby="overall-score-heading">
        <div>
          <h2 id="overall-score-heading">Overall workout score</h2>
          <p className="overall-score" data-empty={overall.reps === 0 || undefined}>{scoreText(overall.sum, overall.reps)}</p>
          {overall.reps > 0 && <p>Average across {overall.reps} scored {overall.reps === 1 ? 'rep' : 'reps'}</p>}
        </div>
        <p className="instructor-note">Keep this screen open so your instructor can review your results.</p>
      </section>
      <section className="panel exercise-totals" aria-labelledby="exercise-totals-heading">
        <h2 id="exercise-totals-heading">Overall by exercise</h2>
        <dl>
          {[...exercises].map(([id, item]) => (
            <div key={id}><dt>{item.name}</dt><dd>{scoreText(item.sum, item.reps)} · {item.reps} scored</dd></div>
          ))}
        </dl>
      </section>

      {breakdown.map(({ set, canReplay, number, score }) => (
        <details key={set.stepId} className="panel set-result">
          <summary><strong>{set.name} · Set {number}</strong> · {score} · {set.reps.length}/{set.target} reps</summary>
          {set.reps.length > 0 && !set.recording?.video && (
            <p>{canReplay ? 'Webcam recording unavailable. You can still replay the skeleton.' : 'Replay unavailable for this set.'}</p>
          )}
          {set.reps.length > 0 && (
            <ol className="rep-results">
              {set.reps.map((rep, index) => {
                const tips = repTips(rep, set.exerciseId)
                const strengths = repStrengths(rep, set.exerciseId)
                return (
                  <li key={rep.startT}>
                    <div><strong>Rep {index + 1} · {rep.score}/100</strong></div>
                    <div>Wrist {rep.sensor.score}/100 · MoveNet {rep.camera.score}/100</div>
                    <div>Range · Wrist {Math.round(rep.sensor.romPct)}% · MoveNet {Math.round(rep.camera.romPct)}%</div>
                    {rep.camera.formPct !== undefined && <div>MoveNet posture in range · {rep.camera.formPct}% of frames</div>}
                    {strengths.length > 0 && (
                      <div className="rep-tips">
                        <strong>What went well</strong>
                        <ul>{strengths.map((tip) => <li key={tip.title}>{tip.title}</li>)}</ul>
                      </div>
                    )}
                    {tips.length > 0 && (
                      <div className="rep-tips rep-tips-correction">
                        <strong>What to work on</strong>
                        <ul>{tips.map((tip) => <li key={tip.title}>{tip.detail}</li>)}</ul>
                      </div>
                    )}
                    {canReplay && (
                      <button type="button" onClick={() => setReplay({ set, rep, number: index + 1 })}>Replay rep {index + 1}</button>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </details>
      ))}

      {replay?.set.recording && (
        <RepReplay clip={replay.set.recording} rep={replay.rep} title={`${replay.set.name} · Rep ${replay.number}`}
          onClose={() => setReplay(null)} />
      )}
    </main>
  )
}
