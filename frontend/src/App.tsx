import { useState } from 'react'
import WorkoutSetup from './components/workout_setup'
import WorkoutSession from './components/workout_session'
import WorkoutResults from './components/workout_results'
import type { WorkoutResult, WorkoutStep } from './exercise/workout'

function App() {
  const [steps, setSteps] = useState<WorkoutStep[]>([])
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<WorkoutResult | null>(null)

  if (results) {
    return <WorkoutResults result={results} onEdit={() => { setResults(null); setRunning(false) }} />
  }
  if (running) {
    return <WorkoutSession steps={steps} onEdit={() => setRunning(false)} onComplete={setResults} />
  }
  return <WorkoutSetup steps={steps} setSteps={setSteps} onContinue={() => setRunning(true)} />
}

export default App
