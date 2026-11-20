import { useCallback, useEffect, useRef, useState } from 'react'
import type { Sensors } from './use_sensor'
import type { Motion } from '../bluetooth/sensor'
import { buildProfile, RepTracker } from '../exercise/engine'
import type { ExerciseConfig, Profile, Rep, Sample } from '../exercise/engine'

// idle -> rest (hold still) -> reps (do 3 reps) -> ready -> tracking
export type Phase = 'idle' | 'rest' | 'reps' | 'ready' | 'tracking'
const REST_MS = 3000

export function useExercise(sensors: Sensors, exercise: ExerciseConfig) {
  const { status, subscribeMotion } = sensors
  const [phase, setPhase] = useState<Phase>('idle')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [reps, setReps] = useState<Rep[]>([])
  const [message, setMessage] = useState('')

  const phaseRef = useRef<Phase>('idle')
  const restBuf = useRef<Sample[]>([])
  const repBuf = useRef<Sample[]>([])
  const trackerRef = useRef<RepTracker | null>(null)
  const progressRef = useRef(0) // live 0..1+, read by the progress bar
  const timerRef = useRef<number | undefined>(undefined)

  const go = useCallback((next: Phase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  // Every motion sample from the sensor lands here
  useEffect(() => {
    return subscribeMotion((m: Motion) => {
      const sample: Sample = { t: m.t, angle: exercise.axis === 'pitch' ? m.pitch : m.roll }
      const current = phaseRef.current
      if (current === 'rest') {
        restBuf.current.push(sample)
      } else if (current === 'reps') {
        repBuf.current.push(sample)
      } else if (current === 'tracking' && trackerRef.current) {
        const rep = trackerRef.current.push(sample)
        progressRef.current = trackerRef.current.progress
        if (rep) setReps((previous) => [...previous, rep])
      }
    })
  }, [subscribeMotion, exercise.axis])

  // If the sensor drops mid-session, stop whatever was running
  useEffect(() => {
    if (status !== 'connected' && phaseRef.current !== 'idle' && phaseRef.current !== 'ready') {
      window.clearTimeout(timerRef.current)
      go(profile ? 'ready' : 'idle')
      setMessage('Sensor disconnected.')
    }
  }, [status, profile, go])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const startCalibration = useCallback(() => {
    if (status !== 'connected') {
      setMessage('Connect the sensor first.')
      return
    }
    restBuf.current = []
    repBuf.current = []
    trackerRef.current = null
    setReps([])
    setMessage('Hold your arm still in the starting position...')
    go('rest')
    timerRef.current = window.setTimeout(() => {
      setMessage(exercise.calibrationCue)
      go('reps')
    }, REST_MS)
  }, [status, exercise.calibrationCue, go])

  const finishCalibration = useCallback(() => {
    const result = buildProfile(restBuf.current, repBuf.current, exercise)
    if (!result.ok) {
      setProfile(null)
      setMessage(result.reason)
      go('idle')
      return
    }
    setProfile(result.profile)
    setMessage(`Calibrated from ${result.profile.reps} reps. Your range is about ${Math.round(result.profile.rom)}°. Press Start when you're ready.`)
    go('ready')
  }, [exercise, go])

  const startTracking = useCallback(() => {
    if (!profile) return
    trackerRef.current = new RepTracker(profile)
    progressRef.current = 0
    setReps([])
    setMessage('Go ahead. Reps are counted automatically.')
    go('tracking')
  }, [profile, go])

  const stopTracking = useCallback(() => {
    setMessage('Stopped.')
    go('ready')
  }, [go])

  return { phase, profile, reps, message, progressRef, startCalibration, finishCalibration, startTracking, stopTracking }
}