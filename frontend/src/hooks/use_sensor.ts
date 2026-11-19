import { useCallback, useEffect, useRef, useState } from 'react'
import { connectSensors } from '../ble/sensors'
import type { ImuSample, Vitals } from '../ble/sensors'

export type SensorStatus = 'disconnected' | 'connecting' | 'connected'
export type Sensors = ReturnType<typeof useSensors>

export function useSensors() {
  const imuRef = useRef<ImuSample | null>(null) // ~50 Hz, so no re-renders
  const deviceRef = useRef<BluetoothDevice | null>(null)
  const [status, setStatus] = useState<SensorStatus>('disconnected')
  const [vitals, setVitals] = useState<Vitals | null>(null) // ~1 Hz, fine as state
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(async () => {
    if (!('bluetooth' in navigator)) {
      setError('Web Bluetooth is not supported here. Use Chrome or Edge.')
      return
    }
    setError(null)
    setStatus('connecting')
    try {
      const device = await connectSensors((sample) => { imuRef.current = sample }, setVitals)
      deviceRef.current = device
      device.addEventListener('gattserverdisconnected', () => {
        imuRef.current = null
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

  return { status, vitals, error, imuRef, connect, disconnect }
}