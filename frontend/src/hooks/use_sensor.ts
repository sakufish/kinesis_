import { useCallback, useEffect, useRef, useState } from 'react'
import { connect_sensors } from '../bluetooth/sensor'
import type { Motion, Vitals } from '../bluetooth/sensor'

export type SensorStatus = 'disconnected' | 'connecting' | 'connected'
export type Sensors = ReturnType<typeof useSensors>

export function useSensors() {
  const deviceRef = useRef<BluetoothDevice | null>(null)
  const motionRef = useRef<Motion | null>(null)
  const [status, setStatus] = useState<SensorStatus>('disconnected')
  const [vitals, setVitals] = useState<Vitals | null>(null)
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(async () => {
    if (!('bluetooth' in navigator)) {
      setError('Web Bluetooth is not supported here. Use Chrome or Edge.')
      return
    }
    setError(null)
    setStatus('connecting')
    try {
      const device = await connect_sensors(setVitals, (m) => { motionRef.current = m })
      deviceRef.current = device
      device.addEventListener('gattserverdisconnected', () => {
        motionRef.current = null
        setVitals(null)
        setStatus('disconnected')
      })
      setStatus('connected')
    } catch (e) {
      setStatus('disconnected')
      
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) {
        setError(e instanceof Error ? e.message : String(e))
      }
    }
  }, [])

  const disconnect = useCallback(() => deviceRef.current?.gatt?.disconnect(), [])

  useEffect(() => () => { deviceRef.current?.gatt?.disconnect() }, [])

  return { status, vitals, error, motionRef, connect, disconnect }
}