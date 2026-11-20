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
    calibrationCue: 'Raise your arm in a smooth arc, then lower it. Do 3 slow, comfortable reps, then press Done.',
  },
  {
    id: 'bicep-curl',
    name: 'Bicep curl',
    axis: 'roll',
    targetReps: 10,
    minRomDeg: 15,
    calibrationCue: 'Curl up and lower slowly. Do 3 comfortable reps, then press Done.',
  },
]