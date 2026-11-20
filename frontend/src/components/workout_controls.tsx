import type { Arm } from '../exercise/workout'

export function WorkoutCountdown({ seconds, label }: { seconds: number; label: string }) {
  const clock = seconds < 60 ? String(seconds) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <div className="workout-countdown" role="timer" aria-label={`${label} ${seconds} seconds`}>
      <time dateTime={`PT${seconds}S`}>{clock}</time>
      <span>{label}</span>
    </div>
  )
}

export function WristSelect({ arm, onChange }: { arm: Arm; onChange: (arm: Arm) => void }) {
  return (
    <label className="wrist-select">
      Sensor wrist{' '}
      <select value={arm} onChange={(event) => onChange(event.target.value === 'left' ? 'left' : 'right')}>
        <option value="right">Right</option>
        <option value="left">Left</option>
      </select>
    </label>
  )
}
