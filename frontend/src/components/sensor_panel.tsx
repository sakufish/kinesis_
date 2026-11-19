import type { Sensors } from '../hooks/use_sensor'

export default function SensorPanel({ sensors }: { sensors: Sensors }) {
  const { status, vitals, error, connect, disconnect } = sensors

  return (
    <section className="panel" aria-labelledby="sensor-heading">
      <h2 id="sensor-heading">Sensors</h2>
      <dl>
        <div><dt>Heart rate</dt><dd>{vitals?.bpm != null ? `${vitals.bpm} bpm` : '-'}</dd></div>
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