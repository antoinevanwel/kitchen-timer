import { createLinearGradient, createRadialGradient, createSignal, touchFeedback } from "@solidrt/core"
import type { PointerEvent } from "@solidrt/core"
import {
  BEZEL_R,
  CENTER,
  FACE_R,
  DETENTS,
  DETENT_DEG,
  HUB_R,
  LABELS,
  NUMBER_R,
  SIZE,
  angleAt,
  detentAt,
  detentMs,
  edgePath,
  polar,
  ticksPath,
  turnAt,
  turnBetween,
  wedgePath,
} from "./dial-math"

const RED = "#e8432b"
export const INK = "#26282b"

export const BEZEL = createLinearGradient(0.15, 0, 0.85, 1, [
  { offset: 0, color: "#f4f5f6" },
  { offset: 0.45, color: "#b9bdc2" },
  { offset: 0.55, color: "#9fa4aa" },
  { offset: 1, color: "#e3e5e8" },
])
export const FACE = createRadialGradient(0.5, 0.42, 0.62, [
  { offset: 0, color: "#ffffff" },
  { offset: 1, color: "#eceae4" },
])
const HUB = createLinearGradient(0.1, 0, 0.9, 1, [
  { offset: 0, color: "#f2f3f4" },
  { offset: 0.5, color: "#a7acb2" },
  { offset: 1, color: "#d9dcdf" },
])
const HUB_SHINE = createRadialGradient(0.38, 0.3, 0.5, [
  { offset: 0, color: "rgba(255,255,255,0.75)" },
  { offset: 1, color: "rgba(255,255,255,0)" },
])

const MINOR_TICKS = ticksPath(false)
const MAJOR_TICKS = ticksPath(true)
const NUMBER_SIZE = 24
const NUMBERS = LABELS.map((l) => {
  let [x, y] = polar(l.deg, NUMBER_R)
  return { label: l.text, x, y }
})

/** A circle of radius `r` around the dial's center, as an oval's box. */
function disc(r: number) {
  return { x: CENTER - r, y: CENTER - r, w: r * 2, h: r * 2 }
}

type Grab = {
  pointer: number
  angle: number
  /** Detent position, fractional between detents. */
  value: number
  travel: number
  moved: boolean
  detent: number
}

/**
 * The analog dial, a layout component: a `size`-square view showing `ms`
 * as a red wedge from twelve o'clock, on the non-linear SCALE (fine steps
 * near zero, coarser ones further round). Turning it like a knob snaps to
 * detents, reported in ms through `onSet` when the finger lifts; a touch
 * that does not turn changes nothing. While turning, `onTurn` reports the
 * time under the finger, then null when it lifts. While `ringing` it
 * shakes and its ring flashes; stopping the alarm is the window's (any
 * touch does it), so a touch here still turns the dial, from zero.
 */
export function Dial(props: {
  size: number
  ms: number
  ringing: boolean
  /** -1, 0 or 1: which way the ringing shake leans this beat. */
  shake: number
  onSet: (ms: number) => void
  onTurn?: (ms: number | null) => void
}) {
  // The detent under the finger while turning, else null (show props.ms).
  let [turning, setTurning] = createSignal<number | null>(null)
  let grab: Grab | null = null

  let down = (e: PointerEvent) => {
    if (grab) return
    let dx = e.localX - CENTER
    let dy = e.localY - CENTER
    if (dx * dx + dy * dy > BEZEL_R * BEZEL_R) return
    let value = detentAt(props.ms)
    grab = { pointer: e.pointerId, angle: angleAt(e.localX, e.localY), value, travel: 0, moved: false, detent: Math.round(value) }
  }

  let move = (e: PointerEvent) => {
    if (!grab || e.pointerId !== grab.pointer) return
    let angle = angleAt(e.localX, e.localY)
    let dx = e.localX - CENTER
    let dy = e.localY - CENTER
    // Near the center the angle swings wildly for a tiny move: follow it
    // without turning the dial.
    let turn = dx * dx + dy * dy < 20 * 20 ? 0 : turnBetween(grab.angle, angle)
    grab.angle = angle
    grab.travel += Math.abs(turn)
    grab.value = Math.max(0, Math.min(DETENTS, grab.value + turn / DETENT_DEG))
    if (!grab.moved && grab.travel < 4) return
    grab.moved = true
    let detent = Math.round(grab.value)
    if (detent !== grab.detent) {
      grab.detent = detent
      touchFeedback("selection")
    }
    setTurning(detent)
    props.onTurn?.(detentMs(detent))
  }

  let up = (e: PointerEvent) => {
    if (!grab || e.pointerId !== grab.pointer) return
    let g = grab
    grab = null
    setTurning(null)
    props.onTurn?.(null)
    if (g.moved) props.onSet(detentMs(Math.round(g.value)))
  }

  let cancel = (e: PointerEvent) => {
    if (!grab || e.pointerId !== grab.pointer) return
    grab = null
    setTurning(null)
    props.onTurn?.(null)
  }

  let shown = () => {
    let d = turning()
    return d !== null ? d / DETENTS : turnAt(props.ms)
  }

  return (
    <view
      width={props.size}
      height={props.size}
      designSize={[SIZE, SIZE]}
      rotate={props.shake * 0.05}
      transition={{ rotate: { duration: 120 } }}
    >
      <view
        label="dial"
        width={SIZE}
        height={SIZE}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
      >
        {/* bezel and face */}
        <d-oval {...disc(BEZEL_R)} color={BEZEL} shadow={{ y: 10, blur: 28, color: "#0009" }} />
        <d-oval {...disc(FACE_R + 4)} color="#7d8288" />
        <d-oval {...disc(FACE_R)} color={FACE} />
        {/* time left */}
        <d-path d={wedgePath(shown())} color={RED} />
        <d-path d={edgePath(shown())} drawStyle="stroke" strokeWidth={4} color={INK} />
        {/* scale */}
        <d-path d={MINOR_TICKS} drawStyle="stroke" strokeWidth={2} color={INK} />
        <d-path d={MAJOR_TICKS} drawStyle="stroke" strokeWidth={4} color={INK} />
        {NUMBERS.map((n) => (
          <d-text anchor="middle" x={n.x} y={n.y - NUMBER_SIZE * 0.66} fontSize={NUMBER_SIZE} fontWeight={600} color={INK}>
            {n.label}
          </d-text>
        ))}
        {/* the ring flashes red while the alarm rings */}
        <d-oval
          {...disc(BEZEL_R - 5)}
          drawStyle="stroke"
          strokeWidth={10}
          color={props.ringing && props.shake > 0 ? RED : "rgba(232,67,43,0)"}
        />
        {/* hub */}
        <d-oval {...disc(HUB_R)} color={HUB} shadow={{ y: 4, blur: 10, color: "#0007" }} />
        <d-oval {...disc(HUB_R - 6)} color={HUB_SHINE} />
      </view>
    </view>
  )
}
