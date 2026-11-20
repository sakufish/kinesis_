import type { Dispatch, SetStateAction } from 'react'
import { EXERCISES } from '../exercise/exercises'
import type { StepType, WorkoutStep } from '../exercise/workout'
import sideArt from '../assets/kinesis/left.png'
import cornerArt from '../assets/kinesis/bottomRight.png'
import runner from '../assets/kinesis/model.png'
import wordmark from '../assets/kinesis/KinesisText.png'
import soloIcon from '../assets/kinesis/SOLO.png'
import soloHoverIcon from '../assets/kinesis/SOLO_hover.png'
import homeIcon from '../assets/kinesis/home.png'
import type { ExerciseId } from '../exercise/engine'

const exerciseOrbits: Record<ExerciseId, string> = { 'arm-rainbow': 'orbit-rainbows', 'bicep-curl': 'orbit-curl', squat: 'orbit-squat' }

function stepName(step: WorkoutStep) {
  return step.kind === 'rest' ? 'Rest' : EXERCISES.find((exercise) => exercise.id === step.exerciseId)?.name
}

export function WorkoutOverview({ steps, currentId, onEdit }: { steps: WorkoutStep[]; currentId: number; onEdit?: () => void }) {
  const currentIndex = steps.findIndex((step) => step.id === currentId)
  return (
    <section className="panel workout-overview" aria-labelledby="workout-overview-heading">
      <div className="workout-overview-header">
        <h2 id="workout-overview-heading">Workout plan</h2>
        {onEdit && <button className="back-button" type="button" onClick={onEdit}><img src={homeIcon} alt="" />Edit plan</button>}
      </div>
      <ol>
        {steps.map((step, index) => (
          <li key={step.id} aria-current={step.id === currentId ? 'step' : undefined} data-done={index < currentIndex || undefined}>
            <span>{stepName(step)}</span>
            <span>{Number(step.amount)} {step.kind === 'rest' ? 'sec' : Number(step.amount) === 1 ? 'rep' : 'reps'}</span>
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
      <img className="setup-art setup-art-side" src={sideArt} alt="" />
      <img className="setup-art setup-art-corner" src={cornerArt} alt="" />
      <img className="setup-art setup-art-runner" src={runner} alt="" />
      <header className="setup-hero">
        <img className="wordmark" src={wordmark} alt="Kinesis" />
        <h1>Build your <span>workout</span></h1>
      </header>
      <form className="workout-builder" onSubmit={(event) => {
        event.preventDefault()
        if (hasExercise) onContinue()
      }}>
        <section className="workout-picker" aria-label="Exercises and rest">
          <div className="workout-bank">
            {EXERCISES.map((exercise) => {
              return (
                <button className={`orbit-option ${exerciseOrbits[exercise.id]}`} key={exercise.id} type="button"
                  onClick={() => addStep({ kind: 'exercise', exerciseId: exercise.id }, exercise.targetReps)}>
                  <span className="orbit-disc" aria-hidden="true">
                    {exercise.id === 'bicep-curl' ? <span className="orbit-person"><img src={soloIcon} alt="" /><img src={soloHoverIcon} alt="" /></span>
                      : <span className={exercise.id === 'squat' ? 'orbit-squat-mark' : 'orbit-arcs'} />}
                    <span className="orbit-add">+</span>
                  </span>
                  <span className="orbit-label">{exercise.name}</span>
                </button>
              )
            })}
            <button className="orbit-option orbit-rest" type="button" onClick={() => addStep({ kind: 'rest' }, 30)}>
              <span className="orbit-disc" aria-hidden="true"><span className="orbit-pause" /><span className="orbit-add">+</span></span>
              <span className="orbit-label">Rest</span>
            </button>
          </div>
        </section>

        <section className="panel plan-editor" aria-labelledby="workout-order-heading">
          <div className="workout-overview-header">
            <h2 id="workout-order-heading">Workout order</h2>
            <span className="plan-count" aria-live="polite">{steps.length} {steps.length === 1 ? 'step' : 'steps'}</span>
          </div>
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
          <footer className="workout-builder-footer">
            <button className="workout-continue" type="submit" disabled={!hasExercise}>Continue to workout</button>
          </footer>
        </section>
      </form>
    </main>
  )
}
