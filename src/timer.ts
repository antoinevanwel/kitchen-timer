// The timer's state: when it ends, the clock it is read against, and what the
// OS armed for it. Module-level signals (a single-window, client-only app);
// every write happens in an event handler, a promise callback or an effect's
// apply phase.
import { createSignal } from "@solidrt/core"
import type { NotificationKind } from "flux:notify"
import type { Wake } from "sol:events"
import { ALARM_ID, SNOOZE_ACTION, SNOOZE_MS, STALE_MS, STOP_ACTION, armAlarm, disarmAlarm, loadEndAt } from "./alarm"

const [endAt, setEndAt] = createSignal<number | null>(null)
const [now, setNow] = createSignal(Date.now())
/**
 * What the OS armed for the current timer: "alarm" rings on its own,
 * "notification" posts once with a sound, null means nothing (the app has
 * to ring by itself), undefined while no answer came yet.
 */
const [armed, setArmed] = createSignal<NotificationKind | null | undefined>(undefined)

export { endAt, now, armed }

/** Moves the clock the timer is read against to the present. */
export function tick() {
  setNow(Date.now())
}

/** Time left in ms; 0 when no timer runs or it is up. */
export function remainingMs(): number {
  let end = endAt()
  return end === null ? 0 : Math.max(0, end - now())
}

/** The timer reached its end and nobody stopped it yet. */
export function ringing(): boolean {
  let end = endAt()
  return end !== null && now() >= end
}

/** Starts (or re-sets) the timer to end `ms` from now. */
export function startTimer(ms: number) {
  let end = Date.now() + ms
  setNow(Date.now())
  setEndAt(end)
  setArmed(undefined)
  armAlarm(end).then(
    (kind) => {
      if (endAt() === end) setArmed(kind)
    },
    (e) => console.error("Could not arm the alarm:", e),
  )
}

/** Clears the timer and silences the alarm. */
export function stopTimer() {
  setEndAt(null)
  setArmed(undefined)
  disarmAlarm().catch((e) => console.error("Could not cancel the alarm:", e))
}

/**
 * A minute more: on the running timer, or one minute from now when none
 * runs or it already rang (the alarm is silenced by the touch first).
 */
export function snooze() {
  let end = endAt()
  let left = end === null ? 0 : Math.max(0, end - Date.now())
  startTimer(left + SNOOZE_MS)
}

/**
 * Picks up a timer set before the app last ended: re-arms one still
 * running (the OS keeps it, so this only refreshes it), keeps one that went
 * off recently so it can be stopped, and forgets a stale one.
 */
export async function restore() {
  let end = await loadEndAt()
  if (end === null || endAt() !== null) return
  let t = Date.now()
  if (t - end > STALE_MS) {
    await disarmAlarm()
    return
  }
  setNow(t)
  setEndAt(end)
  if (end > t) setArmed(await armAlarm(end))
}

/** A tap on the alarm notification or one of its actions. */
export function handleWake(wake: Wake) {
  if (wake.action === undefined || wake.id !== ALARM_ID) return
  console.log(`notification tap: ${wake.action ?? "body"}`)
  if (wake.action === STOP_ACTION) stopTimer()
  else if (wake.action === SNOOZE_ACTION) snooze()
  else tick()
}
