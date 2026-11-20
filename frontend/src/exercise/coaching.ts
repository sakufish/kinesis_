import type { LiveIssue, ScoredRep } from './workout'

export type CoachingTip = { title: string; detail: string }

export const formTips: Record<LiveIssue, CoachingTip> = {
  'out-of-frame': { title: 'Bring your arm into view', detail: 'Step back until the camera can see your sensor-side shoulder, elbow, wrist and hip.' },
  'elbow-drift': { title: 'Keep your elbow by your side', detail: 'Hold your upper arm still and let your forearm do the curl.' },
  'torso-lean': { title: 'Keep your torso steady', detail: 'Stack your shoulders over your hips and avoid leaning or swinging as you lift.' },
  'elbow-bend': { title: 'Keep a soft bend in your elbow', detail: 'Hold the same small bend as your arm follows the arc.' },
}

export const techniqueTips: Record<string, CoachingTip> = {
  'bicep-curl': { title: 'Curl smoothly', detail: 'Keep your elbow by your side and lower your arm under control.' },
  'arm-rainbow': { title: 'Trace a smooth arc', detail: 'Keep your torso steady and lower your arm to where it started.' },
}

export function repStrengths(rep: ScoredRep, exerciseId: string): CoachingTip[] {
  const strengths: CoachingTip[] = []

  if ((rep.camera.formPct ?? 0) >= 95) {
    strengths.push(exerciseId === 'bicep-curl'
      ? { title: 'Steady elbow and torso', detail: 'Your upper arm stayed by your side and your torso stayed steady through the curl.' }
      : { title: 'Steady form through the arc', detail: 'Your torso stayed steady and you kept a consistent bend in your elbow.' })
  }
  if (!rep.sensor.flags.includes('shallow') && !rep.camera.flags.includes('shallow')) {
    strengths.push({ title: 'Good range', detail: 'Both the wrist sensor and the camera picked up a movement close to your practice range.' })
  }
  if (![...rep.sensor.flags, ...rep.camera.flags].some((flag) => flag === 'fast' || flag === 'slow')) {
    strengths.push({ title: 'Good pace', detail: 'Your rep stayed within the tempo range you set during practice.' })
  }
  return strengths
}

export function repTips(rep: ScoredRep, exerciseId: string): CoachingTip[] {
  const tips = rep.camera.formIssues.map((issue) => formTips[issue])
  const flags = new Set([...rep.sensor.flags, ...rep.camera.flags])
  if (rep.camera.flags.includes('shallow')) {
    tips.push(exerciseId === 'bicep-curl'
      ? { title: 'Use more of your curl range', detail: 'Lift a little higher within your calibrated range, then return to the starting position.' }
      : { title: 'Trace more of the arc', detail: 'Reach the height you used in calibration, then lower your arm all the way back.' })
  } else if (rep.sensor.flags.includes('shallow')) {
    tips.push({ title: 'Match your practice wrist angle', detail: 'Follow the same arm path and keep your wrist position consistent with your practice reps.' })
  }
  if (flags.has('fast')) tips.push({ title: 'Slow the rep down', detail: 'Control the lift and lower at the pace you practiced.' })
  else if (flags.has('slow')) tips.push({ title: 'Keep the rep moving', detail: 'Use a steady pace through the whole motion, then pause at the starting position.' })
  return tips
}
