import { useEffect, useRef } from 'react'
import type { Sensors } from '../hooks/useSensors'

const GRAVITY = 9.81
const MOTION_LIMIT = 3

export default function SensorPanel({ sensors }: { sensors: Sensors }) {
  const { status, vitals, error, imuRef, connect, disconnect } = sensors
  const motionRef = useRef<HTMLOutputElement>(null)
  const signalRef = useRef<HTMLOutputElement>(null)

  useEffect(() => {
    const id = setInterval(() => {
      const s = imuRef.current
      const motion = s ? Math.abs(Math.hypot(...s.acc) - GRAVITY) : null
      if (motionRef.current) motionRef.current.value = motion == null ? '-' : motion.toFixed(1)
      if (signalRef.current) {
        signalRef.current.value = motion == null ? '-' : motion > MOTION_LIMIT ? 'Moving' : 'Steady'
      }
    }, 100)
    return () => clearInterval(id)
  }, [imuRef])

  return (
    <section className="panel" aria-labelledby="sensor-heading">
      <h2 id="sensor-heading">Sensors</h2>
      <dl>
        <div><dt>Heart rate</dt><dd>{vitals?.bpm != null ? `${vitals.bpm} bpm` : '-'}</dd></div>
        <div><dt>SpO2</dt><dd>{vitals?.spo2 != null ? `${vitals.spo2}%` : '-'}</dd></div>
        <div><dt>Motion</dt><dd><output ref={motionRef}>-</output></dd></div>
        <div><dt>Vitals signal</dt><dd><output ref={signalRef}>-</output></dd></div>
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