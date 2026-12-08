// The alarm as the OS holds it: plain TS over the flux modules (no Solid).
//
// The timer's end time is the one piece of state. It is kept in a file so a
// restarted app (killed in the background, opened from the launcher after
// the alarm went off) knows the timer, and it is handed to the OS as a
// timed notification of the alarm kind, which the OS fires with the app
// closed: on Android it rings with the alarm sound and brings the window
// up over the lock screen.
import { cancelNotification, notify, type NotificationKind } from "flux:notify"
import { file } from "flux:fs"

export const ALARM_ID = "timer"
export const STOP_ACTION = "stop"
export const SNOOZE_ACTION = "snooze"
/** The snooze adds a minute. */
export const SNOOZE_MS = 60_000
/** The snooze action's label on the notification. */
export const SNOOZE_LABEL = "Snooze"
/** An end time this long past is stale: the timer is forgotten, not rung. */
export const STALE_MS = 60 * 60_000

const STATE = file("timer.json")

// Writes run one after another, so a quick re-set never lands before an
// earlier one and leaves the older time armed.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(work: () => Promise<T>): Promise<T> {
  let next = queue.catch(() => {}).then(work)
  queue = next
  return next
}

/** The saved end time in epoch ms, or null when no timer is set. */
export async function loadEndAt(): Promise<number | null> {
  try {
    if (!(await STATE.exists())) return null
    let saved = await STATE.json()
    return typeof saved?.endAt === "number" ? saved.endAt : null
  } catch {
    return null
  }
}

async function saveEndAt(endAt: number | null) {
  await STATE.write(JSON.stringify({ endAt }), { atomic: true })
}

/**
 * Sets the alarm for `endAt` (epoch ms), replacing any earlier one.
 * Resolves with what the OS will present ("alarm" or "notification"), or
 * null when it cannot notify here (no notifications on this platform, or
 * the person denied them): then only the open app can ring.
 */
export function armAlarm(endAt: number): Promise<NotificationKind | null> {
  return serial(async () => {
    await saveEndAt(endAt)
    try {
      // Take down a notification that already went off (and its sound): a
      // re-arm with the same id would leave it showing until the new time.
      await cancelNotification(ALARM_ID)
      let record = await notify(ALARM_ID, {
        title: "Kookwekker",
        body: "Time's up!",
        at: Math.round(endAt),
        kind: "alarm",
        sound: "alarm",
        // Not shown when it comes due with the app on screen: the app rings
        // itself then (index.tsx). Android and iOS only; a desktop shows it.
        quiet: true,
        actions: [
          // Neither opens the window: the person stays where they were.
          // The background entry (background.ts) acts on the tap; a running
          // window gets it too and follows (timer.ts).
          { id: STOP_ACTION, label: "Stop" },
          { id: SNOOZE_ACTION, label: SNOOZE_LABEL },
        ],
      })
      return record.kind
    } catch (e) {
      let name = (e as Error).name
      if (name === "NotSupportedError" || name === "NotAllowedError") return null
      throw e
    }
  })
}

/** Clears the timer and silences the alarm (also one that is ringing). */
export function disarmAlarm(): Promise<void> {
  return serial(async () => {
    await saveEndAt(null)
    try {
      await cancelNotification(ALARM_ID)
    } catch (e) {
      if ((e as Error).name !== "NotSupportedError") throw e
    }
  })
}
