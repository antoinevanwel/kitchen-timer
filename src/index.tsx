import {
  availability,
  background,
  createEffect,
  createMemo,
  onSettled,
  createLinearGradient,
  createSignal,
  env,
  permission,
  render,
  safeArea,
  touchFeedback,
  windowSize,
} from "@solidrt/core"
import { createPcmSound } from "@solidrt/core/audio"
import { on } from "sol:events"
import { registerDebug } from "sol:dev"
import { cancelWake, scheduleWake } from "flux:wake"
import { BEZEL, Dial, FACE, INK } from "./dial"
import { formatRemaining } from "./dial-math"
import {
  armed,
  endAt,
  handleWake,
  now,
  remainingMs,
  restore,
  ringing,
  snooze,
  startTimer,
  stopTimer,
  tick,
} from "./timer"

// Registered at the top level, so a wake that started the app (the alarm
// bringing the window up, a tap on the notification) is not missed.
on("wake", handleWake)
restore().catch((e) => console.error("Could not restore the timer:", e))

// Layout, in logical points: the readout's box ("00:00" at 56 pt mono),
// a hint's height, the Snooze button's, the gap between them and the
// window's padding.
const READOUT_W = 168
const READOUT_H = 76
const HINT_H = 40
const BUTTON_H = 48
/** The button's metal rim, as the dial's bezel round its face. */
const RIM = 4
const GAP = 28
const PAD_X = 20
const PAD_Y = 16

const BACKGROUND = createLinearGradient(0, 0, 0.4, 1, [
  { offset: 0, color: "#20262e" },
  { offset: 1, color: "#0e1115" },
])

const RATE = 22050
/** Four short beeps and a pause, looped while the open app rings by itself. */
function beeps(): Int16Array {
  let out = new Int16Array(Math.round(RATE * 1.2))
  for (let b = 0; b < 4; b++) {
    let start = Math.round(RATE * b * 0.15)
    let len = Math.round(RATE * 0.08)
    for (let i = 0; i < len; i++) {
      let env = Math.min(1, i / 80, (len - i) / 80)
      out[start + i] = Math.round(Math.sin((2 * Math.PI * 1760 * i) / RATE) * env * 0.5 * 32767)
    }
  }
  return out
}

/** Asks for the exact-alarm right; the wake itself is only the request. */
async function askExactAlarms() {
  let probe = "exact-permission"
  await scheduleWake(probe, { at: Date.now() + 24 * 3600_000, exact: true })
  await cancelWake(probe)
  // Re-arm a running timer so the OS arms it exact (and as an alarm).
  let end = endAt()
  if (end !== null && end > Date.now()) startTimer(end - Date.now())
}

function Hint(props: { text: string; onPress?: () => void }) {
  return (
    <view
      onPointerDown={() => props.onPress?.()}
      paddingTop={8}
      paddingBottom={8}
      paddingLeft={14}
      paddingRight={14}
      maxWidth={420}
    >
      <d-rect radius={10} color="#2b3139" />
      <text fontSize={14} color="#c9ced6" textAlign="center">
        {props.text}
      </text>
    </view>
  )
}

/**
 * Snooze, a button styled as the dial (a metal bezel round a light face),
 * in a READOUT_W x BUTTON_H slot that keeps its room while the button is
 * away, so nothing moves when the alarm starts. Shown only while the alarm
 * rings: it sets the alarm to ring again in a minute and sends the app to
 * the background (on Android behind the other apps, back to the lock
 * screen when the alarm brought it up over it). It acts the moment the
 * finger lands, since any touch silences the alarm, which would take Snooze
 * away before the finger lifts; that touch goes no further, so the
 * window's any-touch stop does not undo the snooze. A layout component.
 */
function SnoozeButton() {
  return (
    <view label="snooze-slot" width={READOUT_W} maxWidth="100%" height={BUTTON_H}>
      {ringing() ? (
        <view
          label="snooze"
          flexGrow={1}
          padding={RIM}
          onPointerDown={(e) => {
            e.stopPropagation()
            touchFeedback("selection")
            snooze()
            background()
          }}
        >
          <d-rect radius={BUTTON_H / 2} color={BEZEL} shadow={{ y: 4, blur: 12, color: "#0009" }} />
          <view flexGrow={1} alignItems="center" justifyContent="center">
            <d-rect radius={BUTTON_H / 2 - RIM} color={FACE} />
            <text fontSize={18} fontWeight={600} color={INK}>
              Snooze
            </text>
          </view>
        </view>
      ) : null}
    </view>
  )
}

function App() {
  // The time under a finger turning the dial, else null: the readout
  // holds the countdown and shows it instead.
  let [dialed, setDialed] = createSignal<number | null>(null)
  let alarmBeeps = createPcmSound(beeps(), RATE, { loop: true, gain: 0.8 })

  // The clock ticks only while a timer is set.
  createEffect(
    () => endAt() !== null,
    (running) => {
      if (!running) return
      tick()
      let id = setInterval(tick, 250)
      return () => clearInterval(id)
    },
  )

  let notifyOff = () => availability("notify") === "unavailable" || permission("notify") === "denied"

  // When the app last came on screen (epoch ms), null while it is off it.
  let shownAt = createMemo<number | null>((prev) =>
    env.visibility === "visible" ? (prev ?? Date.now()) : null,
  )

  // Ringing: feel it, and sound it from the app while it is on screen,
  // unless the OS is already ringing. The notification is `quiet`, so
  // Android does not show (or sound) it when it comes due with the app in
  // the foreground: then the app is the alarm. When it came due with the
  // app off screen (in the background, or not running), the OS rings with
  // its alarm sound, also once the alarm brings the window up over the lock
  // screen, and the app stays silent: what counts is where the app was at
  // the end time, not where it is now.
  let selfRing = () => {
    let since = shownAt()
    let end = endAt()
    if (!ringing() || since === null || end === null) return false
    let osRings = !notifyOff() && armed() !== null && end < since
    return !osRings
  }
  createEffect(
    () => ringing(),
    (on) => {
      if (on) touchFeedback("warning")
    },
  )
  // For tests and the dev tools: whether it rings, and whether the app's
  // own sound is on (the OS rings otherwise).
  onSettled(() => registerDebug("ringing", () => ({ ringing: ringing(), selfRing: selfRing() })))
  createEffect(
    () => selfRing(),
    (on) => {
      if (!on) return
      alarmBeeps.play()
      return () => alarmBeeps.stop({ fadeOutMs: 100 })
    },
  )

  let shake = () => (ringing() ? (Math.floor(now() / 250) % 2 === 0 ? 1 : -1) : 0)

  // Any touch silences the ringing alarm the moment it lands. Pointer
  // events bubble, so the dial has already seen this down and goes on to
  // turn from zero if the finger moves.
  let anyDown = () => {
    if (ringing()) stop()
  }

  // The running timer (and the alarm the OS holds for it) goes off the
  // moment the dial starts turning; lifting the finger sets the new one.
  let turn = (ms: number | null) => {
    if (ms !== null && endAt() !== null) stopTimer()
    setDialed(ms)
  }
  let set = (ms: number) => {
    if (ms <= 0) return
    touchFeedback("toggleOn")
    startTimer(ms)
  }
  let stop = () => {
    touchFeedback("toggleOff")
    stopTimer()
  }

  let exactOff = () =>
    !notifyOff() && availability("wake") !== "unavailable" && permission("exact-wake") !== "granted"

  // Landscape puts the readout left of the dial, portrait above it. The
  // dial takes all the room the readout, the gaps and a hint leave it.
  let landscape = () => windowSize().width > windowSize().height
  let hintShown = () => notifyOff() || exactOff()
  let dialSize = () => {
    let s = windowSize()
    let inset = safeArea()
    let w = s.width - inset.left - inset.right - 2 * PAD_X
    // Portrait has Snooze below the dial; landscape puts it under
    // the readout, beside the dial.
    let button = landscape() ? 0 : BUTTON_H + GAP
    let h = s.height - inset.top - inset.bottom - 2 * PAD_Y - button - (hintShown() ? HINT_H + GAP : 0)
    let room = landscape() ? Math.min(w - READOUT_W - GAP, h) : Math.min(w, h - READOUT_H - GAP)
    return Math.max(180, room)
  }

  return (
    <window title="Kitchen Timer" flexDirection="column" alignItems="center" justifyContent="center" gap={GAP}
      paddingTop={safeArea().top + PAD_Y} paddingBottom={safeArea().bottom + PAD_Y}
      paddingLeft={safeArea().left + PAD_X} paddingRight={safeArea().right + PAD_X}
      onPointerDown={anyDown}>
      <d-rect color={BACKGROUND} />
      <view flexDirection={landscape() ? "row" : "column"} alignItems="center" gap={GAP}>
        <view alignItems="center" gap={GAP}>
          <text fontSize={56} fontWeight={700} fontFamily="mono" color={ringing() ? "#ff6a50" : "#f2f2f2"}>
            {ringing() ? "00:00" : formatRemaining(dialed() ?? remainingMs())}
          </text>
          {landscape() ? <SnoozeButton /> : null}
        </view>
        <Dial
          size={dialSize()}
          ms={remainingMs()}
          ringing={ringing()}
          shake={shake()}
          onSet={set}
          onTurn={turn}
        />
      </view>
      {notifyOff() ? (
        <Hint text="Notifications are off: the timer only rings while the app is open." />
      ) : exactOff() ? (
        <Hint text="Exact alarms are off, so the alarm may ring late. Tap to allow." onPress={() => void askExactAlarms()} />
      ) : null}
      {landscape() ? null : <SnoozeButton />}
    </window>
  )
}

render(() => <App />)
