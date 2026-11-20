import { useCallback, useEffect, useRef, useState } from 'react'
import { connect_sensors } from '../bluetooth/sensor'
import type { Motion, Vitals } from '../bluetooth/sensor'

export type SensorStatus = 'disconnected' | 'connecting' | 'connected'
export type Sensors = ReturnType<typeof useSensors>

export function useSensors(onVitals: (reading: Vitals) => void) {
  const mounted = useRef(false)
  const deviceRef = useRef<BluetoothDevice | null>(null)
  const motionRef = useRef<Motion | null>(null)
  const listeners = useRef(new Set<(m: Motion) => void>())
  const [status, setStatus] = useState<SensorStatus>('disconnected')
  const [vitals, setVitals] = useState<Vitals | null>(null)
  const [error, setError] = useState<string | null>(null)

  const subscribeMotion = useCallback((fn: (m: Motion) => void) => {
    listeners.current.add(fn)
    return () => { listeners.current.delete(fn) }
  }, [])

  const connect = useCallback(async () => {
    if (!('bluetooth' in navigator)) {
      setError('Web Bluetooth is not supported here. Use Chrome or Edge.')
      return
    }
    setError(null)
    setStatus('connecting')
    try {
      const device = await connect_sensors((reading) => {
        if (!mounted.current) return
        setVitals(reading)
        onVitals(reading)
      }, (m) => {
        if (!mounted.current) return
        motionRef.current = m
        listeners.current.forEach((fn) => fn(m))
      })
      if (!mounted.current) {
        device.gatt?.disconnect()
        return
      }
      deviceRef.current = device
      device.addEventListener('gattserverdisconnected', () => {
        if (!mounted.current) return
        motionRef.current = null
        setVitals(null)
        setStatus('disconnected')
      })
      setStatus('connected')
    } catch (e) {
      if (!mounted.current) return
      setStatus('disconnected')
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) {
        setError(e instanceof Error ? e.message : String(e))
      }
    }
  }, [onVitals])

  const disconnect = useCallback(() => deviceRef.current?.gatt?.disconnect(), [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      deviceRef.current?.gatt?.disconnect()
    }
  }, [])

  return { status, vitals, error, motionRef, subscribeMotion, connect, disconnect }
}
