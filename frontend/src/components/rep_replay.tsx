import { useEffect, useRef, useState } from 'react'
import type { ScoredRep, SetRecording } from '../exercise/workout'
import { drawSkeletonPreview } from '../pose'

type Props = { clip: SetRecording; rep: ScoredRep; title: string; onClose: () => void }

function drawAt(canvas: HTMLCanvasElement | null, clip: SetRecording, seconds: number) {
  const context = canvas?.getContext('2d')
  if (!context) return
  const t = clip.startedAt + seconds * 1000
  let lo = 0
  let hi = clip.frames.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (clip.frames[mid].t <= t) lo = mid + 1
    else hi = mid
  }
  drawSkeletonPreview(context, clip.frames[Math.max(0, lo - 1)]?.points ?? [])
}

export default function RepReplay({ clip, rep, title, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const start = Math.max(0, (rep.startT - clip.startedAt - 200) / 1000)
  const end = (rep.endT - clip.startedAt + 100) / 1000
  const position = useRef(start)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const showVideo = clip.video !== null && !failed

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    drawAt(canvasRef.current, clip, start)
  }, [clip, start])

  useEffect(() => {
    const video = videoRef.current
    if (!showVideo || !video || !clip.video) return
    const url = URL.createObjectURL(clip.video)
    video.src = url
    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }
  }, [clip.video, showVideo])

  useEffect(() => {
    if (!playing) return
    const video = videoRef.current
    const started = performance.now() - position.current * 1000
    let frame: number
    function update(now: number) {
      const current = video ? video.currentTime : (now - started) / 1000
      position.current = Math.min(current, end)
      drawAt(canvasRef.current, clip, position.current)
      if (current >= end || video?.ended) {
        video?.pause()
        setPlaying(false)
      } else {
        frame = requestAnimationFrame(update)
      }
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [clip, end, playing, showVideo])

  function togglePlayback() {
    const video = videoRef.current
    if (playing) {
      video?.pause()
      setPlaying(false)
      return
    }
    if (position.current >= end - 0.05 || video?.ended) {
      position.current = start
      if (video) video.currentTime = start
    }
    if (video) {
      void video.play().then(() => setPlaying(true)).catch(() => { setPlaying(false); setFailed(true) })
    } else {
      setPlaying(true)
    }
  }

  return (
    <dialog ref={dialogRef} className="rep-replay" aria-labelledby="rep-replay-heading" onClose={onClose}>
      <div className="workout-overview-header">
        <h2 id="rep-replay-heading">{title}</h2>
        <form method="dialog"><button type="submit">Close</button></form>
      </div>
      <div className="replay-views">
        <div>
          <h3>Webcam</h3>
          {showVideo ? (
            <video ref={videoRef} className="rep-video" aria-label="Recorded webcam" preload="auto" muted playsInline
              onLoadedMetadata={(event) => { event.currentTarget.currentTime = start; setReady(true) }}
              onError={() => { setPlaying(false); setFailed(true) }} />
          ) : <p>Webcam recording unavailable.</p>}
        </div>
        <div>
          <h3>MoveNet skeleton</h3>
          <canvas ref={canvasRef} className="rep-skeleton" width="360" height="280" role="img" aria-label="Recorded pose skeleton" />
        </div>
      </div>
      <div className="replay-controls">
        <button type="button" disabled={showVideo && !ready} onClick={togglePlayback}>{playing ? 'Pause' : 'Play rep'}</button>
      </div>
    </dialog>
  )
}
