import type { Dispatch, SetStateAction } from 'react'
import { EXERCISES } from '../exercise/exercises'
import type { StepType, WorkoutStep } from '../exercise/workout'

function stepName(step: WorkoutStep) {
  return step.kind === 'rest' ? 'Rest' : EXERCISES.find((exercise) => exercise.id === step.exerciseId)?.name
}

export function WorkoutOverview({ steps, currentId, onEdit }: { steps: WorkoutStep[]; currentId: number; onEdit?: () => void }) {
  return (
    <section className="panel workout-overview" aria-labelledby="workout-overview-heading">
      <div className="workout-overview-header">
        <h2 id="workout-overview-heading">Workout plan</h2>
        {onEdit && <button type="button" onClick={onEdit}>Edit plan</button>}
      </div>
      <ol>
        {steps.map((step) => (
          <li key={step.id} aria-current={step.id === currentId ? 'step' : undefined}>
            {`${stepName(step)} · ${Number(step.amount)} ${step.kind === 'rest' ? 'sec' : 'reps'}`}
          </li>
        ))}
      </ol>
    </section>
  )
}

type SetupProps = {
  steps: WorkoutStep[]
  setSteps: Dispatch<SetStateAction<WorkoutStep[]>>
  onContinue: () => void
}

export default function WorkoutSetup({ steps, setSteps, onContinue }: SetupProps) {
  const hasExercise = steps.some((step) => step.kind === 'exercise')

  function addStep(step: StepType, amount: number) {
    setSteps((current) => {
      const id = current.reduce((max, item) => Math.max(max, item.id), 0) + 1
      return [...current, { ...step, id, amount: String(amount) }]
    })
  }

  function moveStep(index: number, direction: -1 | 1) {
    setSteps((current) => {
      const destination = index + direction
      if (destination < 0 || destination >= current.length) return current
      const next = [...current]
      next[index] = current[destination]
      next[destination] = current[index]
      return next
    })
  }

  return (
    <main className="workout-setup">
      <h1>Build your workout</h1>
      <form className="workout-builder" onSubmit={(event) => {
        event.preventDefault()
        if (hasExercise) onContinue()
      }}>
        <section className="panel" aria-labelledby="workout-bank-heading">
          <h2 id="workout-bank-heading">Add to your workout</h2>
          <div className="workout-bank">
            {EXERCISES.map((exercise) => (
              <button key={exercise.id} type="button" onClick={() => addStep({ kind: 'exercise', exerciseId: exercise.id }, exercise.targetReps)}>
                <span aria-hidden="true">+</span> {exercise.name}
              </button>
            ))}
            <button type="button" onClick={() => addStep({ kind: 'rest' }, 30)}>
              <span aria-hidden="true">+</span> Rest
            </button>
          </div>
        </section>

        <section className="panel" aria-labelledby="workout-order-heading">
          <h2 id="workout-order-heading">Workout order</h2>
          {steps.length === 0 ? (
            <p className="workout-empty">Add an exercise to start building your workout.</p>
          ) : (
            <ol className="workout-steps">
              {steps.map((step, index) => {
                const unit = step.kind === 'rest' ? 'Seconds' : 'Reps'
                const name = stepName(step)
                return (
                  <li key={step.id} className="workout-step">
                    <span className="workout-step-name">{name}</span>
                    <label className="workout-amount">
                      <span>{unit}</span>
                      <input type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required value={step.amount}
                        aria-label={`${unit} for ${name}, step ${index + 1}`}
                        onChange={(event) => {
                          const amount = event.currentTarget.value
                          setSteps((current) => current.map((item) => item.id === step.id ? { ...item, amount } : item))
                        }} />
                    </label>
                    <div className="workout-step-actions">
                      <button type="button" disabled={index === 0} onClick={() => moveStep(index, -1)} aria-label={`Move step ${index + 1} up`}>↑</button>
                      <button type="button" disabled={index === steps.length - 1} onClick={() => moveStep(index, 1)} aria-label={`Move step ${index + 1} down`}>↓</button>
                      <button type="button" onClick={() => setSteps((current) => current.filter((item) => item.id !== step.id))}
                        aria-label={`Remove ${name}, step ${index + 1}`}>Remove</button>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        <footer className="workout-builder-footer">
          <button className="workout-continue" type="submit" disabled={!hasExercise}>Continue to workout</button>
        </footer>
      </form>
    </main>
  )
}
