import { test, expect, type Locator } from "@solidrt/test"
import { notifications } from "flux:notify"
import { file } from "flux:fs"
import { DETENT_DEG, FINE_STEP_MS, detentMs } from "../src/dial-math"

/** The readout's time left, in ms. */
function readoutMs(root: Locator): number {
  let [m, sec] = (root.find({ text: /^\d\d:\d\d$/ }).text ?? "").split(":").map(Number)
  return (m * 60 + sec) * 1000
}

type Box = { x: number; y: number; width: number; height: number }

/** A point on the dial `deg` clockwise from twelve o'clock, well inside the face. */
function onDial(box: Box, deg: number) {
  let r = box.width * 0.36
  let rad = (deg * Math.PI) / 180
  return { x: box.x + box.width / 2 + r * Math.sin(rad), y: box.y + box.height / 2 - r * Math.cos(rad) }
}

test(
  "turning the dial a quarter sets its detent and arms the alarm",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    expect(root.find({ text: "00:00" }).visible).toBe(true)
    let dial = root.find({ label: "dial" }).box
    // Portrait: Snooze's slot sits below the dial.
    let slot = root.find({ label: "snooze-slot" }).box
    expect(slot.y >= dial.y + dial.height && slot.y + slot.height <= 915).toBe(true)
    await app.drag(onDial(dial, 0), onDial(dial, 45), { durationMs: 200 })
    await app.drag(onDial(dial, 45), onDial(dial, 90), { durationMs: 200 })
    await app.frame(2)
    // Each 45-degree turn snaps to a detent when the finger lifts.
    let quarter = detentMs(Math.round(Math.round(45 / DETENT_DEG) + 45 / DETENT_DEG))
    let shown = readoutMs(root)
    expect(shown > quarter - 3000 && shown <= quarter).toBe(true)
    // The re-arm after the second turn queues behind the first: wait for
    // the armed time to agree with the readout (within a second).
    let left = 0
    let quiet = false
    for (let i = 0; i < 60; i++) {
      let armed = (await notifications()).find((n) => n.id === "timer")
      left = armed?.at !== undefined ? armed.at - Date.now() : 0
      quiet = armed?.quiet ?? false
      if (Math.abs(left - readoutMs(root)) < 1000) break
      await app.frame(1)
    }
    expect(left > quarter - 3000 && left <= quarter).toBe(true)
    // Not shown when due with the app on screen: the app rings itself then.
    expect(quiet).toBe(true)
  },
  { size: [412, 915] },
)

test(
  "a tap without turning leaves the time alone",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await app.tap(onDial(dial, 120))
    await app.frame(2)
    expect(root.find({ text: "00:00" }).visible).toBe(true)
    expect(readoutMs(root)).toBe(0)
  },
  { size: [412, 915] },
)

test(
  "the timer rings at zero and a tap on the dial clears it",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await app.drag(onDial(dial, 0), onDial(dial, 8), { durationMs: 150 })
    await app.frame(2)
    let shown = readoutMs(root)
    expect(shown > 0 && shown <= FINE_STEP_MS).toBe(true)
    await app.advance(FINE_STEP_MS + 1000)
    // Ringing: the readout turns red. A touch on the dial stops it.
    expect(root.find({ text: "00:00" }).visible).toBe(true)
    await app.advance(1000)
    expect(root.find({ text: "00:00" }).visible).toBe(true)
    await app.tap(onDial(dial, 200))
    await app.frame(2)
    expect(readoutMs(root)).toBe(0)
    // The cancel is async: wait for it to land.
    let armed = true
    for (let i = 0; i < 30 && armed; i++) {
      armed = (await notifications()).some((n) => n.id === "timer")
      if (armed) await app.frame(1)
    }
    expect(armed).toBe(false)
  },
  { size: [412, 915], fps: 20 },
)

test(
  "while turning, the readout holds the countdown and shows the dialed time",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await app.drag(onDial(dial, 0), onDial(dial, 60), { durationMs: 200 })
    await app.frame(2)
    let first = detentMs(Math.round(60 / DETENT_DEG))
    let set = readoutMs(root)
    expect(set > first - 3000 && set <= first).toBe(true)
    // Grab the dial again and turn it on to 90 degrees without lifting.
    let quarter = detentMs(Math.round(90 / DETENT_DEG))
    let from = onDial(dial, 60)
    let to = onDial(dial, 90)
    let mid = onDial(dial, 75)
    await app.input([
      { type: "pointer", action: "down", x: from.x, y: from.y, pointerType: "touch" },
      { type: "pointer", action: "move", x: mid.x, y: mid.y, pointerType: "touch" },
      { type: "pointer", action: "move", x: to.x, y: to.y, pointerType: "touch" },
    ])
    await app.frame(2)
    expect(readoutMs(root)).toBe(quarter)
    // The running timer's alarm went off the moment the dial started turning.
    let armed = false
    for (let i = 0; i < 30; i++) {
      armed = (await notifications()).some((n) => n.id === "timer")
      if (!armed) break
      await app.frame(1)
    }
    expect(armed).toBe(false)
    await app.advance(3000)
    expect(readoutMs(root)).toBe(quarter)
    await app.input([{ type: "pointer", action: "up", x: to.x, y: to.y, pointerType: "touch" }])
    await app.advance(2000)
    let after = readoutMs(root)
    expect(after < quarter && after >= quarter - 3000).toBe(true)
  },
  { size: [412, 915] },
)

test(
  "in landscape the readout sits left of the dial",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let readout = root.find({ text: "00:00" }).box
    let dial = root.find({ label: "dial" }).box
    expect(readout.x + readout.width <= dial.x).toBe(true)
    // The dial fills the height the paddings (and a hint, if one shows) leave.
    expect(dial.height >= 412 - 2 * 16 - 40 - 28 - 1).toBe(true)
    // Snooze's slot sits under the readout, left of the dial, and the two
    // together are centered on the dial.
    let slot = root.find({ label: "snooze-slot" }).box
    expect(slot.y >= readout.y + readout.height && slot.x + slot.width <= dial.x).toBe(true)
    let group = (readout.y + slot.y + slot.height) / 2
    expect(Math.abs(group - (dial.y + dial.height / 2)) < 2).toBe(true)
  },
  { size: [915, 412] },
)

/** Sets a short timer and lets it run out, so the app is ringing. */
async function ringOut(app: Parameters<Parameters<typeof test>[1]>[0], root: Locator, dial: Box) {
  await app.drag(onDial(dial, 0), onDial(dial, 8), { durationMs: 150 })
  await app.frame(2)
  expect(readoutMs(root) > 0).toBe(true)
  await app.advance(FINE_STEP_MS + 1000)
  expect(root.find({ text: "00:00" }).visible).toBe(true)
}

/** Waits for the armed alarm to be there (true) or gone (false). */
async function alarmArmed(app: Parameters<Parameters<typeof test>[1]>[0], want: boolean): Promise<boolean> {
  let armed = !want
  for (let i = 0; i < 30 && armed !== want; i++) {
    armed = (await notifications()).some((n) => n.id === "timer")
    if (armed !== want) await app.frame(1)
  }
  return armed
}

test(
  "a touch anywhere silences the alarm the moment it lands",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await ringOut(app, root, dial)
    // Below the dial, away from it: only the down, no lift yet.
    let x = dial.x + dial.width / 2
    let y = Math.min(dial.y + dial.height + 20, 900)
    await app.input([{ type: "pointer", action: "down", x, y, pointerType: "touch" }])
    await app.frame(2)
    expect(await alarmArmed(app, false)).toBe(false)
    await app.input([{ type: "pointer", action: "up", x, y, pointerType: "touch" }])
    await app.advance(2000)
    expect(readoutMs(root)).toBe(0)
    expect(await alarmArmed(app, false)).toBe(false)
  },
  { size: [412, 915], fps: 20 },
)

test(
  "turning the dial while it rings silences it and sets a new timer",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await ringOut(app, root, dial)
    await app.drag(onDial(dial, 0), onDial(dial, 60), { durationMs: 200 })
    await app.frame(2)
    let want = detentMs(Math.round(60 / DETENT_DEG))
    let shown = readoutMs(root)
    expect(shown > want - 3000 && shown <= want).toBe(true)
    expect(await alarmArmed(app, true)).toBe(true)
  },
  { size: [412, 915], fps: 20 },
)

test(
  "the app sounds the alarm itself when it was on screen at the end time",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await ringOut(app, root, dial)
    expect(await app.debug("ringing")).toEqual({ ringing: true, selfRing: true })
  },
  { size: [412, 915], fps: 20 },
)

test(
  "an alarm that came due with the app off screen is left to the OS to sound",
  async (app) => {
    // The app was not running at the end time: the OS rang, and the alarm
    // then brought the window up (over the lock screen).
    await file("timer.json").write(JSON.stringify({ endAt: Date.now() - 5000 }))
    await app.load(() => import("@/index.tsx"))
    let state: unknown = null
    for (let i = 0; i < 30; i++) {
      state = await app.debug("ringing")
      if ((state as { ringing: boolean }).ringing) break
      await app.frame(1)
    }
    expect(state).toEqual({ ringing: true, selfRing: false })
  },
  { size: [412, 915], fps: 20 },
)

/** Taps the middle of the node labelled `label`. */
async function tapLabel(app: Parameters<Parameters<typeof test>[1]>[0], root: Locator, label: string) {
  let b = root.find({ label }).box
  await app.tap({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
}

test(
  "Snooze on a ringing alarm silences it and rings again in a minute",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    let dial = root.find({ label: "dial" }).box
    await ringOut(app, root, dial)
    await tapLabel(app, root, "snooze")
    await app.frame(2)
    let shown = readoutMs(root)
    expect(shown > 58_000 && shown <= 60_000).toBe(true)
    expect(await app.debug("ringing")).toEqual({ ringing: false, selfRing: false })
    expect(await alarmArmed(app, true)).toBe(true)
  },
  { size: [412, 915], fps: 20 },
)

test(
  "Snooze shows only while the alarm rings",
  async (app) => {
    let root = await app.load(() => import("@/index.tsx"))
    await app.frame(1)
    expect(root.find({ label: "snooze" }).visible).toBe(false)
    let dial = root.find({ label: "dial" }).box
    await app.drag(onDial(dial, 0), onDial(dial, 8), { durationMs: 150 })
    await app.frame(2)
    expect(root.find({ label: "snooze" }).visible).toBe(false)
    await app.advance(FINE_STEP_MS + 1000)
    expect(root.find({ label: "snooze" }).visible).toBe(true)
    // Any other touch silences the alarm and takes Snooze away.
    await app.tap({ x: 10, y: 10 })
    await app.frame(2)
    expect(root.find({ label: "snooze" }).visible).toBe(false)
  },
  { size: [412, 915], fps: 20 },
)
