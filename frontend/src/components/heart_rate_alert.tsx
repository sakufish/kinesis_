import { useEffect, useRef } from 'react'

export default function HeartRateAlert({ bpm }: { bpm: number }) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { heading.current?.focus() }, [])

  return (
    <section className="panel heart-rate-alert" role="alert">
      <h2 ref={heading} tabIndex={-1}>High heart rate detected</h2>
      <p>Your wrist sensor reported <strong>{bpm} BPM</strong>. Stop exercising and sit down. Ask your instructor or someone nearby to check on you.</p>
      <p>If you have chest pain, feel faint, or are struggling to breathe, call emergency services now.</p>
    </section>
  )
}
