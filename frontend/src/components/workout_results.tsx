import { useState } from 'react'
import type { ScoredRep, SetResult } from '../exercise/workout'
import { repStrengths, repTips } from '../exercise/coaching'
import RepReplay from './rep_replay'

function scoreText(total: number, count: number) {
  return count ? `${Math.round(total / count * 10) / 10}/100` : 'No scored reps'
}

export default function WorkoutResults({ sets, onEdit }: { sets: SetResult[]; onEdit: () => void }) {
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

  return (
    <main className="workout-results">
      <header className="workout-overview-header">
        <h1>Workout results</h1>
        <button type="button" onClick={onEdit}>Back to plan</button>
      </header>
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
