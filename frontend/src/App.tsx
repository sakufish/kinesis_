import { useEffect, useRef, useState } from 'react'
import type { PoseDetector } from '@tensorflow-models/pose-detection'
import { angleJoints, createPoseDetector, drawPose, drawSkeletonPreview, getMirroredPose, type PosePoints } from './pose'
import {useSensors} from './hooks/use_sensor'
import SensorPanel from './components/sensor_panel'
import ExercisePanel from './components/exercise_panel'
import WorkoutSetup, { WorkoutOverview, type WorkoutStep } from './components/workout_setup'

type RecordedFrame = { elapsed: number; points: PosePoints }
type Recording = { startedAt: number; frames: RecordedFrame[] }

function WorkoutView({ steps, onEdit }: { steps: WorkoutStep[]; onEdit: () => void }) {
  const sensors = useSensors()
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skeletonRef = useRef<HTMLCanvasElement>(null)
  const readouts = useRef<(HTMLOutputElement | null)[]>([])
  const latestPose = useRef<PosePoints>([])
  const recording = useRef<Recording | null>(null)
  const playbackFrame = useRef<number | undefined>(undefined)
  const [mode, setMode] = useState<'live' | 'recording' | 'playing'>('live')
  const [clip, setClip] = useState<RecordedFrame[]>([])

  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const skeleton = skeletonRef.current?.getContext('2d')
    if (!video || !canvas || !context || !skeleton) return

    let stream: MediaStream | undefined
    let detector: PoseDetector | undefined
    let frameId: number | undefined
    let frameInFlight = false
    let cancelled = false

    const displayAngles = (angles: (number | null)[]) => {
      readouts.current.forEach((readout, index) => {
        const angle = angles[index]
        const value = angle == null ? '-' : `${angle}°`
        if (readout && readout.value !== value) readout.value = value
      })
    }

    const showLivePose = (points: PosePoints) => {
      latestPose.current = points
      const capture = recording.current
      if (capture) capture.frames.push({ elapsed: performance.now() - capture.startedAt, points })
      if (playbackFrame.current === undefined) drawSkeletonPreview(skeleton, points)
    }

    const clearPose = () => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      displayAngles([])
      showLivePose([])
    }

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        const track = stream.getVideoTracks()[0]
        track?.addEventListener('ended', clearPose)
        video.srcObject = stream
        const poseDetector = await createPoseDetector()
        if (cancelled) {
          poseDetector.dispose()
          return
        }

        detector = poseDetector

        const drawFrame = async () => {
          frameId = undefined
          frameInFlight = true

          try {
            const [pose] = await poseDetector.estimatePoses(video)
            if (cancelled || track?.readyState === 'ended') return

            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }

            const points = getMirroredPose(pose?.keypoints ?? [], canvas.width)
            displayAngles(drawPose(context, points))
            showLivePose(points)
            frameId = video.requestVideoFrameCallback(drawFrame)
          } catch (error) {
            if (!cancelled) {
              clearPose()
              console.error('Could not track the pose.', error)
            }
          } finally {
            frameInFlight = false
            if (cancelled) poseDetector.dispose()
          }
        }

        frameId = video.requestVideoFrameCallback(drawFrame)
      } catch (error) {
        if (!cancelled) console.error('Could not start webcam pose tracking.', error)
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      if (playbackFrame.current !== undefined) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = undefined
      recording.current = null
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId)
      if (!frameInFlight) detector?.dispose()
      stream?.getTracks().forEach((track) => {
        track.removeEventListener('ended', clearPose)
        track.stop()
      })
      video.srcObject = null
      clearPose()
    }
  }, [])

  function toggleRecording() {
    const now = performance.now()
    const capture = recording.current
    if (capture) {
      capture.frames.push({ elapsed: now - capture.startedAt, points: latestPose.current })
      setClip(capture.frames.some(({ points }) => points.some(Boolean)) ? capture.frames : [])
      recording.current = null
      setMode('live')
      return
    }

    recording.current = { startedAt: now, frames: [{ elapsed: 0, points: latestPose.current }] }
    setMode('recording')
  }

  function togglePlayback() {
    const context = skeletonRef.current?.getContext('2d')
    if (!context || clip.length === 0) return

    const stopPlayback = () => {
      if (playbackFrame.current !== undefined) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = undefined
      drawSkeletonPreview(context, latestPose.current)
      setMode('live')
    }

    if (playbackFrame.current !== undefined) {
      stopPlayback()
      return
    }

    const startedAt = performance.now()
    const duration = clip[clip.length - 1].elapsed
    let index = 0

    const playFrame = (now: number) => {
      const elapsed = now - startedAt
      if (elapsed >= duration) {
        stopPlayback()
        return
      }

      const previous = index
      while (index + 1 < clip.length && clip[index + 1].elapsed <= elapsed) index += 1
      if (index !== previous) drawSkeletonPreview(context, clip[index].points)
      playbackFrame.current = requestAnimationFrame(playFrame)
    }

    drawSkeletonPreview(context, clip[0].points)
    playbackFrame.current = requestAnimationFrame(playFrame)
    setMode('playing')
  }

  return (
    <main className="layout">
      <section className="panel camera-panel" aria-labelledby="camera-heading">
        <h2 id="camera-heading">Webcam</h2>
        <div className="camera">
          <video ref={videoRef} aria-label="Live webcam" autoPlay muted playsInline />
          <canvas ref={canvasRef} className="pose-overlay" aria-hidden="true" />
        </div>
      </section>

      <div className="workout-controls">
        <WorkoutOverview steps={steps} onEdit={onEdit} />
        <SensorPanel sensors={sensors} />
        <ExercisePanel sensors={sensors} />
      </div>

      <details className="panel pose-details">
        <summary>Pose details and replay</summary>
        <div className="pose-details-content">
          <section aria-labelledby="angle-heading">
            <h2 id="angle-heading">Angles</h2>
            <dl>
              {angleJoints.map(({ name }, index) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <output aria-live="off" ref={(element) => { readouts.current[index] = element }}>-</output>
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="skeleton-heading">
            <h2 id="skeleton-heading">Skeleton</h2>
            <canvas ref={skeletonRef} className="skeleton" width="360" height="280" role="img" aria-label="Pose skeleton" />
            <div className="replay-controls">
              <button type="button" onClick={toggleRecording} disabled={mode === 'playing'}>
                {mode === 'recording' ? 'Stop recording' : 'Record'}
              </button>
              <button type="button" onClick={togglePlayback} disabled={mode === 'recording' || clip.length === 0}>
                {mode === 'playing' ? 'Stop playback' : 'Play'}
              </button>
            </div>
          </section>
        </div>
      </details>
    </main>
  )
}

function App() {
  const [steps, setSteps] = useState<WorkoutStep[]>([])
  const [showWorkout, setShowWorkout] = useState(false)

  return showWorkout
    ? <WorkoutView steps={steps} onEdit={() => setShowWorkout(false)} />
    : <WorkoutSetup steps={steps} setSteps={setSteps} onContinue={() => setShowWorkout(true)} />
}

export default App
