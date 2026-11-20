import { useEffect, useRef } from 'react'
import type { Sensors } from '../hooks/use_sensor'

export default function SensorPanel({ sensors }: { sensors: Sensors }) {
  const { status, vitals, error, motionRef, connect, disconnect } = sensors
  const rollRef = useRef<HTMLOutputElement>(null)
  const pitchRef = useRef<HTMLOutputElement>(null)

  useEffect(() => {
    const set = (el: HTMLOutputElement | null, value: string) => {
      if (el && el.value !== value) el.value = value
    }
    const id = setInterval(() => {
      const m = motionRef.current
      set(rollRef.current, m ? `${m.roll.toFixed(1)}°` : '-')
      set(pitchRef.current, m ? `${m.pitch.toFixed(1)}°` : '-')
    }, 100)
    return () => clearInterval(id)
  }, [motionRef])

  return (
    <section className="panel" aria-labelledby="sensor-heading">
      <h2 id="sensor-heading">Sensors</h2>
      <dl>
        <div><dt>Heart rate</dt><dd>{vitals?.bpm != null ? `${vitals.bpm} bpm` : '-'}</dd></div>
        <div><dt>Wrist roll</dt><dd><output ref={rollRef}>-</output></dd></div>
        <div><dt>Wrist pitch</dt><dd><output ref={pitchRef}>-</output></dd></div>
      </dl>
      <div className="replay-controls">
        {status === 'connected' ? (
          <button type="button" onClick={disconnect}>Disconnect</button>
        ) : (
          <button type="button" onClick={() => void connect()} disabled={status === 'connecting'}>
            {status === 'connecting' ? 'Connecting...' : 'Connect sensor'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}