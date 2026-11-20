import type { ExerciseConfig } from './engine'

// Adding an exercise = adding an entry here. The ranges are NOT stored here:
// they are measured per person during calibration.
export const EXERCISES: ExerciseConfig[] = [
  {
    id: 'arm-rainbow',
    name: 'Arm rainbows',
    axis: 'pitch',
    targetReps: 10,
    minRomDeg: 15,
    cameraCue: 'Face the camera with your shoulder, elbow, wrist and hip in view.',
    calibrationCue: 'Raise your arm in a smooth arc. Lower it to the starting position and pause briefly after each rep.',
  },
  {
    id: 'bicep-curl',
    name: 'Bicep curl',
    axis: 'roll',
    targetReps: 10,
    minRomDeg: 15,
    cameraCue: 'Turn sideways with the sensor arm facing the camera. Keep your shoulder, elbow, wrist and hip in view.',
    calibrationCue: 'Curl up smoothly. Lower your arm to the starting position and pause briefly after each rep.',
  },
]
