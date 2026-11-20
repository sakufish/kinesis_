import type { PoseFrame, SetRecording } from './workout'

export function startSetRecording(stream: MediaStream) {
  const frames: PoseFrame[] = []
  const startedAt = performance.now()
  let recorder: MediaRecorder | undefined
  let video = Promise.resolve<Blob | null>(null)
  let onFailure = () => {}

  try {
    // A single file allows seeking to each rep without recording the webcam twice.
    recorder = new MediaRecorder(stream, { videoBitsPerSecond: 1_500_000 })
    const capture = recorder
    const chunks: Blob[] = []
    video = new Promise<Blob | null>((resolve) => {
      onFailure = () => resolve(null)
      capture.addEventListener('error', onFailure, { once: true })
      capture.addEventListener('dataavailable', ({ data }) => { if (data.size) chunks.push(data) })
      capture.addEventListener('stop', () => {
        resolve(chunks.length ? new Blob(chunks, { type: capture.mimeType || chunks[0].type }) : null)
      }, { once: true })
    })
    capture.start()
  } catch {
    onFailure()
    recorder = undefined
  }

  let lastFrame = -Infinity
  return {
    addFrame(frame: PoseFrame) {
      if (frame.t >= startedAt && frame.t - lastFrame >= 40) {
        frames.push(frame)
        lastFrame = frame.t
      }
    },
    async stop(): Promise<SetRecording> {
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      return { video: await video, startedAt, frames }
    },
  }
}
