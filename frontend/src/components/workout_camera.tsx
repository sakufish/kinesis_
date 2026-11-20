import { useEffect, useRef, useState } from 'react'
import type { PoseDetector } from '@tensorflow-models/pose-detection'
import { angleJoints, createPoseDetector, drawPose, drawSkeletonPreview, getMirroredPose } from '../pose'
import type { PoseFrame } from '../exercise/workout'

type Props = { onFrame: (frame: PoseFrame) => void; onStream: (stream: MediaStream | null) => void }

export default function WorkoutCamera({ onFrame, onStream }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skeletonRef = useRef<HTMLCanvasElement>(null)
  const readouts = useRef<(HTMLOutputElement | null)[]>([])
  const [retry, setRetry] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [showOverlay, setShowOverlay] = useState(true)

  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const skeleton = skeletonRef.current?.getContext('2d')
    if (!video || !canvas || !context || !skeleton) return

    let stream: MediaStream | undefined
    let detector: PoseDetector | undefined
    let frameId: number | undefined
    let estimating = false
    let cancelled = false
    let ready = false

    const disposeDetector = () => {
      const current = detector
      detector = undefined
      try {
        current?.dispose()
      } catch (error) {
        console.warn('Could not release the MoveNet detector.', error)
      }
    }

    const fail = () => {
      if (cancelled) return
      stream?.getTracks().forEach((track) => track.stop())
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId)
      video.srcObject = null
      onStream(null)
      setStatus('error')
      context.clearRect(0, 0, canvas.width, canvas.height)
      drawSkeletonPreview(skeleton, [])
      readouts.current.forEach((readout) => { if (readout) readout.value = '-' })
    }

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        const track = stream.getVideoTracks()[0]
        track.addEventListener('ended', fail)
        video.srcObject = stream
        const poseDetector = await createPoseDetector()
        detector = poseDetector
        if (cancelled) {
          disposeDetector()
          return
        }

        const drawFrame = async (t: number) => {
          frameId = undefined
          estimating = true
          try {
            const [pose] = await poseDetector.estimatePoses(video)
            if (cancelled || track.readyState === 'ended') return
            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }

            if (!ready) {
              ready = true
              onStream(stream ?? null)
              setStatus('ready')
            }
            const points = getMirroredPose(pose?.keypoints ?? [], canvas.width)
            const angles = drawPose(context, points)
            readouts.current.forEach((readout, index) => {
              const value = angles[index] == null ? '-' : `${angles[index]}°`
              if (readout && readout.value !== value) readout.value = value
            })
            drawSkeletonPreview(skeleton, points)
            onFrame({ t, points })
            frameId = video.requestVideoFrameCallback(drawFrame)
          } catch (error) {
            if (!cancelled) console.error('Could not track the pose.', error)
            fail()
          } finally {
            estimating = false
            if (cancelled) disposeDetector()
          }
        }

        frameId = video.requestVideoFrameCallback(drawFrame)
      } catch (error) {
        if (!cancelled) console.error('Could not start webcam pose tracking.', error)
        fail()
      }
    }

    void start()

    return () => {
      cancelled = true
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId)
      if (!estimating) disposeDetector()
      stream?.getTracks().forEach((track) => {
        track.removeEventListener('ended', fail)
        track.stop()
      })
      video.srcObject = null
    }
  }, [retry, onFrame, onStream])

  return (
    <>
      <section className="panel camera-panel" aria-labelledby="camera-heading">
        <div className="camera-header">
          <h2 id="camera-heading">Webcam</h2>
          <label><input type="checkbox" checked={showOverlay} onChange={(event) => setShowOverlay(event.currentTarget.checked)} /> Show overlay</label>
        </div>
        <div className="camera-frame">
          <div className="camera">
            <video ref={videoRef} aria-label="Live webcam" autoPlay muted playsInline />
            <canvas ref={canvasRef} className="pose-overlay" hidden={!showOverlay} aria-hidden="true" />
          </div>
        </div>
        {status === 'loading' && <p role="status">Starting camera and MoveNet…</p>}
        {status === 'error' && (
          <div>
            <p role="alert">The webcam or MoveNet could not start. Check camera access and try again.</p>
            <button type="button" onClick={() => { setStatus('loading'); setRetry((value) => value + 1) }}>Retry camera</button>
          </div>
        )}
      </section>

      <details className="panel pose-details">
        <summary>Live pose details</summary>
        <div className="pose-details-content">
          <section aria-labelledby="angle-heading">
            <h2 id="angle-heading">Angles</h2>
            <dl>
              {angleJoints.map(({ name }, index) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd><output aria-live="off" ref={(element) => { readouts.current[index] = element }}>-</output></dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="skeleton-heading">
            <h2 id="skeleton-heading">Skeleton</h2>
            <canvas ref={skeletonRef} className="skeleton" width="360" height="280" role="img" aria-label="Live pose skeleton" />
          </section>
        </div>
      </details>
    </>
  )
}
