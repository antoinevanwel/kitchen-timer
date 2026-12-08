// Pure geometry and formatting for the dial: no runtime imports, so a test
// can run it on its own.

/** The dial's design space: a square this many units on a side. */
export const SIZE = 400
export const CENTER = SIZE / 2
/** Outer edge of the metal bezel. */
export const BEZEL_R = 196
/** Outer edge of the white face. */
export const FACE_R = 174
/** Tick ring: outer edge, inner edge of a minute tick and of a five-minute tick. */
export const TICK_OUTER_R = 168
export const TICK_MINOR_R = 159
export const TICK_MAJOR_R = 150
/** Where the numbers sit. */
export const NUMBER_R = 131
/** Radius of the red time wedge. */
export const WEDGE_R = 112
/** Radius of the metal hub in the middle. */
export const HUB_R = 42

/**
 * The dial's scale: every detent is the same turn, but the time a detent
 * adds grows the further the dial is turned. Each band runs `until` ms in
 * steps of `step` ms, starting where the band before it ends.
 */
export const SCALE = [
  { until: 2 * 60_000, step: 10_000 },
  { until: 5 * 60_000, step: 30_000 },
  { until: 15 * 60_000, step: 60_000 },
  { until: 60 * 60_000, step: 5 * 60_000 },
]
/** The finest step, at the start of the dial. */
export const FINE_STEP_MS = SCALE[0].step
/** The time a full turn sets. */
export const MAX_MS = SCALE[SCALE.length - 1].until
/** Detents in a full turn. */
export const DETENTS = SCALE.reduce((n, b, i) => n + (b.until - (i ? SCALE[i - 1].until : 0)) / b.step, 0)
/** The turn of one detent, in degrees. */
export const DETENT_DEG = 360 / DETENTS

/** The time at detent position `d` (fractional between detents), in ms. */
export function detentMs(d: number): number {
  let left = Math.max(0, Math.min(DETENTS, d))
  let from = 0
  for (let b of SCALE) {
    let n = (b.until - from) / b.step
    if (left <= n) return from + left * b.step
    left -= n
    from = b.until
  }
  return MAX_MS
}

/** The detent position (fractional) showing `ms`: the inverse of detentMs. */
export function detentAt(ms: number): number {
  let t = Math.max(0, Math.min(MAX_MS, ms))
  let d = 0
  let from = 0
  for (let b of SCALE) {
    if (t <= b.until) return d + (t - from) / b.step
    d += (b.until - from) / b.step
    from = b.until
  }
  return DETENTS
}

/** The share of a full turn showing `ms`, in [0, 1]. */
export function turnAt(ms: number): number {
  return detentAt(ms) / DETENTS
}

/** The times printed on the face (0 sits at twelve o'clock, where 60 ends). */
const LABELED = [0, 60_000, 2 * 60_000, 3 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000, 30 * 60_000, 45 * 60_000]

/** The face's numbers: their text and where they sit, in degrees. */
export const LABELS = LABELED.map((ms) => ({
  text: String(ms / 60_000),
  deg: turnAt(ms) * 360,
}))

/**
 * The angle of a point around the dial's center, in degrees clockwise from
 * twelve o'clock, in [0, 360).
 */
export function angleAt(x: number, y: number): number {
  let deg = (Math.atan2(x - CENTER, CENTER - y) * 180) / Math.PI
  return deg < 0 ? deg + 360 : deg
}

/** The shortest signed turn from `from` to `to`, in degrees, in (-180, 180]. */
export function turnBetween(from: number, to: number): number {
  let d = (to - from) % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
}

/** A point at `deg` clockwise from twelve o'clock, `r` from the center. */
export function polar(deg: number, r: number): [number, number] {
  let rad = (deg * Math.PI) / 180
  return [CENTER + r * Math.sin(rad), CENTER - r * Math.cos(rad)]
}

const f = (n: number) => n.toFixed(2)

/**
 * The SVG path of the red wedge for `turn` (a share of a full turn, 0-1):
 * a sector from twelve o'clock clockwise, a full disc at 1, empty at 0.
 */
export function wedgePath(turn: number, r = WEDGE_R): string {
  let t = Math.max(0, Math.min(1, turn))
  if (t <= 0.00002) return ""
  let deg = t * 360
  if (deg >= 359.99) {
    // A full circle is two half arcs: one arc cannot end where it starts.
    return `M ${f(CENTER)} ${f(CENTER - r)} A ${r} ${r} 0 1 1 ${f(CENTER)} ${f(CENTER + r)} A ${r} ${r} 0 1 1 ${f(CENTER)} ${f(CENTER - r)} Z`
  }
  let [ex, ey] = polar(deg, r)
  let large = deg > 180 ? 1 : 0
  return `M ${f(CENTER)} ${f(CENTER)} L ${f(CENTER)} ${f(CENTER - r)} A ${r} ${r} 0 ${large} 1 ${f(ex)} ${f(ey)} Z`
}

/**
 * The SVG path of the black line at the wedge's moving edge for `turn`
 * (0-1): from the center out to `r`, at twelve o'clock when nothing is set.
 */
export function edgePath(turn: number, r = WEDGE_R): string {
  let [x, y] = polar(Math.max(0, Math.min(1, turn)) * 360, r)
  return `M ${f(CENTER)} ${f(CENTER)} L ${f(x)} ${f(y)}`
}

/** The tick marks, one per detent, as one path: `major` the labeled ones. */
export function ticksPath(major: boolean): string {
  let parts: string[] = []
  for (let i = 0; i < DETENTS; i++) {
    let deg = i * DETENT_DEG
    if (LABELS.some((l) => Math.abs(l.deg - deg) < 0.01) !== major) continue
    let [x1, y1] = polar(deg, TICK_OUTER_R)
    let [x2, y2] = polar(deg, major ? TICK_MAJOR_R : TICK_MINOR_R)
    parts.push(`M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)}`)
  }
  return parts.join(" ")
}

/** A time left as "mm:ss", rounding up to the next whole second. */
export function formatRemaining(ms: number): string {
  let total = Math.max(0, Math.ceil(ms / 1000))
  let m = Math.floor(total / 60)
  let s = total % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}
