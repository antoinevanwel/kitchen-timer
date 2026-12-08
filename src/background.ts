// The background entry (`solidrt.background` in package.json): plain TS over
// the flux modules, run without a window on each wake. It acts on the alarm
// notification's Stop and Snooze buttons, which do not open the window, so
// they work with the app closed. A running window gets the same wake and
// follows (timer.ts `handleWake`); both doing the work is harmless.
// `sol run` does not push this entry to a dev client: there the window's
// handler alone acts.
import { on } from "sol:events"
import { ALARM_ID, SNOOZE_ACTION, SNOOZE_MS, STOP_ACTION, armAlarm, disarmAlarm } from "./alarm"

on("wake", (wake) => {
  if (wake.action === undefined || wake.id !== ALARM_ID) return
  let work =
    wake.action === STOP_ACTION
      ? disarmAlarm()
      : wake.action === SNOOZE_ACTION
        ? armAlarm(Date.now() + SNOOZE_MS)
        : null
  work?.catch((e) => console.error(`Could not ${wake.action} the alarm:`, e))
})
