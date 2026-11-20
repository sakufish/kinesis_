import type { PoseFrame, SetRecording } from './workout'

const FINALIZE_TIMEOUT_MS = 3000

export function startSetRecording(stream: MediaStream) {
  const frames: PoseFrame[] = []
  const startedAt = performance.now()
  const chunks: Blob[] = []
  const events = new AbortController()
  let recordingStream: MediaStream | undefined
  let recorder: MediaRecorder | undefined
  let stopped: Promise<SetRecording> | undefined
  let resolveVideo = (_blob: Blob | null) => {}
  const video = new Promise<Blob | null>((resolve) => { resolveVideo = resolve })

  function finishVideo(blob: Blob | null) {
    if (events.signal.aborted) return
    events.abort()
    chunks.length = 0
    resolveVideo(blob)
    // Release only the recorder's tracks. The live camera may be needed for the next set.
    try {
      recordingStream?.getTracks().forEach((track) => track.stop())
    } catch (error) {
      console.warn('Could not release a recording track.', error)
    }
  }

  try {
    recordingStream = stream.clone()
    const capture = new MediaRecorder(recordingStream, { videoBitsPerSecond: 1_500_000 })
    recorder = capture
    const { signal } = events
    capture.addEventListener('error', (error) => {
      console.warn('Webcam recording failed.', error)
      finishVideo(null)
    }, { signal })
    capture.addEventListener('dataavailable', ({ data }) => { if (data.size) chunks.push(data) }, { signal })
    capture.addEventListener('stop', () => {
      try {
        finishVideo(chunks.length ? new Blob(chunks, { type: capture.mimeType || chunks[0].type }) : null)
      } catch (error) {
        console.warn('Could not assemble the webcam recording.', error)
        finishVideo(null)
      }
    }, { signal })
    capture.start(1000)
  } catch (error) {
    console.warn('Could not start webcam recording.', error)
    finishVideo(null)
  }

  let lastFrame = -Infinity
  return {
    addFrame(frame: PoseFrame) {
      if (!stopped && frame.t >= startedAt && frame.t - lastFrame >= 40) {
        frames.push(frame)
        lastFrame = frame.t
      }
    },
    stop(): Promise<SetRecording> {
      if (stopped) return stopped
      const timeout = window.setTimeout(() => {
        console.warn('Timed out waiting for the webcam recording.')
        finishVideo(null)
      }, FINALIZE_TIMEOUT_MS)
      stopped = video.then((blob) => {
        window.clearTimeout(timeout)
        return { video: blob, startedAt, frames }
      })
      try {
        if (!events.signal.aborted && recorder && recorder.state !== 'inactive') recorder.stop()
      } catch (error) {
        console.warn('Could not stop webcam recording.', error)
        finishVideo(null)
      }
      return stopped
    },
  }
}
