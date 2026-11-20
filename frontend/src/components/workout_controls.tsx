import type { CSSProperties } from 'react'
import type { Arm } from '../exercise/workout'

export function WorkoutCountdown({ seconds, duration = 3, label }: { seconds: number; duration?: number; label: string }) {
  const clock = seconds < 60 ? String(seconds) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const progress = `${100 * seconds / duration}%`
  return (
    <div className="workout-countdown" role="timer" aria-label={`${label} ${seconds} seconds`}>
      <div className="countdown-ring" data-final={seconds <= 2 || undefined} style={{ '--remaining': progress } as CSSProperties}>
        <time dateTime={`PT${seconds}S`}>{clock}</time>
      </div>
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
