export interface Sample {
  t: number
  angle: number
  formGood?: boolean
}

export interface ExerciseConfig {
  id: string
  name: string
  axis: 'pitch' | 'roll'
  targetReps: number
  minRomDeg: number
  calibrationCue: string
}

export interface Profile {
  rest: number
  sign: 1 | -1
  rom: number
  repMs: number
  reps: number
}

export type CalibrationResult =
  | { ok: true; profile: Profile }
  | { ok: false; reason: string }

export type RepFlag = 'shallow' | 'fast' | 'slow'

export interface Rep {
  index: number
  startT: number
  endT: number
  durationS: number
  romPct: number
  peakAngle: number
  flags: RepFlag[]
  score: number
  cue: string
  formPct?: number
}

// ---- Tunable settings ----
const SMOOTH_MS = 300        // moving-average window for the angle
const START_FRAC = 0.25      // a rep starts when progress passes 25% of the range
const END_FRAC = 0.15        // ...and ends when it falls back under 15%
const MIN_PEAK_FRAC = 0.5    // movements that never reach 50% of the range are ignored as wiggles
const SHALLOW_FRAC = 0.8     // under 80% of the range = "shallow"
const FAST_FRAC = 0.6        // faster than 60% of the usual rep time = "fast"
const SLOW_FACTOR = 2        // slower than 2x the usual rep time = "slow"
const MAX_REP_MS = 20000     // give up on a rep that never finishes
const REST_WOBBLE_DEG = 8    // max movement allowed while holding still
const PEAK_WINDOW_MS = 600   // a peak must be the highest point within +-0.6 s
const MIN_PEAK_GAP_MS = 800

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function smooth(samples: Sample[], windowMs: number): Sample[] {
  const out: Sample[] = []
  let start = 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i].angle
    while (samples[i].t - samples[start].t > windowMs) {
      sum -= samples[start].angle
      start++
    }
    out.push({ t: samples[i].t, angle: sum / (i - start + 1) })
  }
  return out
}

const fail = (reason: string): CalibrationResult => ({ ok: false, reason })

export function buildProfile(
  restSamples: Sample[],
  repSamples: Sample[],
  cfg: ExerciseConfig,
  restWobbleDeg = REST_WOBBLE_DEG,
): CalibrationResult {
  if (restSamples.length < 5) return fail('No sensor data while holding still. Is the sensor connected?')
  if (repSamples.length < 10) return fail('Not enough movement data. Try the calibration again.')

  const restAngles = restSamples.map((s) => s.angle)
  const rest = median(restAngles)
  if (Math.max(...restAngles) - Math.min(...restAngles) > restWobbleDeg) {
    return fail('The starting position moved during calibration. Hold still and try again.')
  }

  const s = smooth(repSamples, SMOOTH_MS)

  let biggest = 0
  for (const p of s) {
    const d = p.angle - rest
    if (Math.abs(d) > Math.abs(biggest)) biggest = d
  }
  if (Math.abs(biggest) < cfg.minRomDeg) {
    return fail(`Movement was too small (under ${cfg.minRomDeg}°). Try bigger, smoother reps.`)
  }
  const sign: 1 | -1 = biggest >= 0 ? 1 : -1
  const v = s.map((p) => ({ t: p.t, v: sign * (p.angle - rest) }))
  const maxV = Math.max(...v.map((x) => x.v))

  const floor = Math.max(cfg.minRomDeg, 0.5 * maxV)
  let peaks: number[] = []
  for (let i = 0; i < v.length; i++) {
    if (v[i].v < floor) continue
    let isMax = true
    for (let j = i - 1; j >= 0 && v[i].t - v[j].t <= PEAK_WINDOW_MS; j--) {
      if (v[j].v > v[i].v) { isMax = false; break }
    }
    for (let j = i + 1; isMax && j < v.length && v[j].t - v[i].t <= PEAK_WINDOW_MS; j++) {
      if (v[j].v >= v[i].v) { isMax = false; break }
    }
    if (isMax) peaks.push(i)
  }

  const merged: number[] = []
  for (const i of peaks) {
    const last = merged[merged.length - 1]
    if (last !== undefined && v[i].t - v[last].t < MIN_PEAK_GAP_MS) {
      if (v[i].v > v[last].v) merged[merged.length - 1] = i
    } else {
      merged.push(i)
    }
  }
  peaks = merged

  const peakValues: number[] = []
  const durations: number[] = []
  for (const i of peaks) {
    const peakV = v[i].v
    let a = i
    while (a > 0 && v[a].v >= START_FRAC * peakV) a--
    let b = i
    while (b < v.length - 1 && v[b].v >= END_FRAC * peakV) b++
    if (v[a].v >= START_FRAC * peakV || v[b].v >= END_FRAC * peakV) continue
    peakValues.push(peakV)
    durations.push(v[b].t - v[a].t)
  }

  if (peakValues.length < 2) {
    return fail('Could not find at least 2 clear reps. Do 3 smooth reps with a pause between them.')
  }

  return {
    ok: true,
    profile: {
      rest,
      sign,
      rom: median(peakValues),
      repMs: median(durations),
      reps: peakValues.length,
    },
  }
}

function describe(flags: RepFlag[]): string {
  if (flags.length === 0) return 'Good rep'
  const parts: string[] = []
  if (flags.includes('fast')) parts.push('Slow down')
  if (flags.includes('shallow')) parts.push(flags.includes('fast') ? 'go a little further' : 'Go a little further')
  if (flags.includes('slow') && parts.length === 0) parts.push('Good, try to keep a steady pace')
  return parts.join(' and ')
}

export class RepTracker {
  progress = 0

  private profile: Profile
  private buf: Sample[] = []
  private moving = false
  private startT = 0
  private peakP = 0
  private count = 0
  private formSamples = 0
  private goodFormSamples = 0
  private needsRest = false

  constructor(profile: Profile) {
    this.profile = profile
  }

  interrupt() {
    this.buf = []
    this.moving = false
    this.needsRest = true
    this.progress = 0
  }

  push(raw: Sample): Rep | null {
    this.buf.push(raw)
    while (this.buf.length > 1 && raw.t - this.buf[0].t > SMOOTH_MS) this.buf.shift()
    const angle = this.buf.reduce((sum, s) => sum + s.angle, 0) / this.buf.length

    const p = (this.profile.sign * (angle - this.profile.rest)) / this.profile.rom
    this.progress = p
    const t = raw.t

    if (this.needsRest) {
      if (p <= END_FRAC) this.needsRest = false
      return null
    }

    if (!this.moving) {
      if (p >= START_FRAC) {
        this.moving = true
        this.startT = t
        this.peakP = p
        this.formSamples = 0
        this.goodFormSamples = 0
      }
      return null
    }

    if (raw.formGood !== undefined) {
      this.formSamples++
      if (raw.formGood) this.goodFormSamples++
    }
    if (p > this.peakP) this.peakP = p
    if (t - this.startT > MAX_REP_MS) {
      this.moving = false
      return null
    }
    if (p > END_FRAC) return null

    this.moving = false
    if (this.peakP < MIN_PEAK_FRAC) return null
    return this.finish(t)
  }

  private finish(endT: number): Rep {
    const durationMs = endT - this.startT
    const flags: RepFlag[] = []
    if (this.peakP < SHALLOW_FRAC) flags.push('shallow')
    if (durationMs < FAST_FRAC * this.profile.repMs) flags.push('fast')
    if (durationMs > SLOW_FACTOR * this.profile.repMs) flags.push('slow')

    const romFactor = Math.min(1, this.peakP / 0.9)
    const tempoFactor = flags.includes('fast') ? Math.min(1, durationMs / (FAST_FRAC * this.profile.repMs)) : 1
    const formRatio = this.formSamples ? this.goodFormSamples / this.formSamples : undefined
    const formFactor = formRatio === undefined ? 1 : 0.6 + 0.4 * formRatio
    this.count++

    return {
      index: this.count,
      startT: this.startT,
      endT,
      durationS: durationMs / 1000,
      romPct: this.peakP * 100,
      peakAngle: this.peakP * this.profile.rom,
      flags,
      score: Math.round(100 * romFactor * tempoFactor * formFactor),
      cue: describe(flags),
      formPct: formRatio === undefined ? undefined : Math.round(formRatio * 100),
    }
  }
}
