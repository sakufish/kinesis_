import type { ExerciseId } from './engine'
import type { LiveIssue, ScoredRep } from './workout'

export type CoachingTip = { title: string; detail: string }

const formTips: Record<LiveIssue, CoachingTip> = {
  'out-of-frame': { title: 'Bring your arm into view', detail: 'Step back until the camera can see your sensor-side shoulder, elbow, wrist and hip.' },
  'elbow-drift': { title: 'Keep your elbow by your side', detail: 'Hold your upper arm still and let your forearm do the curl.' },
  'torso-lean': { title: 'Keep your torso steady', detail: 'Stack your shoulders over your hips and avoid leaning or swinging as you lift.' },
  'elbow-bend': { title: 'Match your practice bend', detail: 'Your elbow bent farther than it did during practice. Use the same bend you practiced as you raise and lower your arm.' },
}

export function formTip(issue: LiveIssue, exerciseId: ExerciseId): CoachingTip {
  if (exerciseId === 'squat') {
    if (issue === 'out-of-frame') return { title: 'Bring your leg into view', detail: 'Step back so the camera can see your sensor-side shoulder, hip, knee and ankle.' }
    if (issue === 'torso-lean') return { title: 'Match your torso angle from practice', detail: 'You leaned farther than you did during calibration. Use the same torso angle as your practice squats.' }
  }
  return formTips[issue]
}

export const techniqueTips: Record<ExerciseId, CoachingTip> = {
  'bicep-curl': { title: 'Curl smoothly', detail: 'Keep your elbow by your side and lower your arm under control.' },
  'arm-rainbow': { title: 'Trace a smooth arc', detail: 'Keep your torso steady and lower your arm to where it started.' },
  squat: { title: 'Squat smoothly', detail: 'Keep the sensor flat against your thigh. Lower to your practice depth and stand all the way back up.' },
}

const formStrengths: Record<ExerciseId, CoachingTip> = {
  'bicep-curl': { title: 'Steady elbow and torso', detail: 'Your upper arm stayed by your side and your torso stayed steady through the curl.' },
  'arm-rainbow': { title: 'Steady form through the arc', detail: 'Your torso stayed steady and your elbow bend stayed close to practice.' },
  squat: { title: 'Steady squat form', detail: 'Your torso angle stayed close to your practice squats.' },
}

const rangeTips: Record<ExerciseId, CoachingTip> = {
  'bicep-curl': { title: 'Use more of your curl range', detail: 'Lift a little higher within your calibrated range, then return to the starting position.' },
  'arm-rainbow': { title: 'Trace more of the arc', detail: 'Reach the height you used in calibration, then lower your arm all the way back.' },
  squat: { title: 'Match your practice depth', detail: 'Lower to the depth you used in calibration, then stand back up.' },
}

export function repStrengths(rep: ScoredRep, exerciseId: ExerciseId): CoachingTip[] {
  const strengths: CoachingTip[] = []

  if ((rep.camera.formPct ?? 0) >= 95) {
    strengths.push(formStrengths[exerciseId])
  }
  if (!rep.sensor.flags.includes('shallow') && !rep.camera.flags.includes('shallow')) {
    strengths.push({ title: 'Good range', detail: 'Both the wrist sensor and the camera picked up a movement close to your practice range.' })
  }
  if (![...rep.sensor.flags, ...rep.camera.flags].some((flag) => flag === 'fast' || flag === 'slow')) {
    strengths.push({ title: 'Good pace', detail: 'Your rep stayed within the tempo range you set during practice.' })
  }
  return strengths
}

export function repTips(rep: ScoredRep, exerciseId: ExerciseId): CoachingTip[] {
  const tips = rep.camera.formIssues.map((issue) => formTip(issue, exerciseId))
  const flags = new Set([...rep.sensor.flags, ...rep.camera.flags])
  if (rep.camera.flags.includes('shallow')) {
    tips.push(rangeTips[exerciseId])
  } else if (rep.sensor.flags.includes('shallow')) {
    tips.push(exerciseId === 'squat'
      ? { title: 'Keep the sensor against your thigh', detail: 'Keep the sensor flat in the same spot as in calibration so it follows your thigh through the rep.' }
      : { title: 'Match your practice wrist angle', detail: 'Follow the same arm path and keep your wrist position consistent with your practice reps.' })
  }
  if (flags.has('fast')) tips.push({ title: 'Slow the rep down', detail: exerciseId === 'squat'
    ? 'Control the descent and stand back up at your practice pace.' : 'Control the lift and lower at the pace you practiced.' })
  else if (flags.has('slow')) tips.push({ title: 'Keep the rep moving', detail: 'Use a steady pace through the whole motion, then pause at the starting position.' })
  return tips
}
