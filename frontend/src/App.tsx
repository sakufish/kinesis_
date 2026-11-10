import { useEffect, useRef } from 'react'
import type { PoseDetector } from '@tensorflow-models/pose-detection'
import { createPoseDetector, drawPose } from './pose'

function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!video || !canvas || !context) return

    let stream: MediaStream | undefined
    let detector: PoseDetector | undefined
    let frameId: number | undefined
    let frameInFlight = false
    let cancelled = false

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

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
            if (cancelled) return

            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth
              canvas.height = video.videoHeight
            }

            drawPose(context, pose?.keypoints ?? [])
            frameId = video.requestVideoFrameCallback(drawFrame)
          } catch (error) {
            if (!cancelled) {
              context.clearRect(0, 0, canvas.width, canvas.height)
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
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId)
      if (!frameInFlight) detector?.dispose()
      stream?.getTracks().forEach((track) => track.stop())
      video.srcObject = null
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [])

  return (
    <>
      <video ref={videoRef} aria-label="Live webcam" autoPlay muted playsInline />
      <canvas ref={canvasRef} className="pose-overlay" aria-hidden="true" />
    </>
  )
}

export default App
