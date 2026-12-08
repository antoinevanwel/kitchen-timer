import { test, expect } from "flux:test"
import { CENTER, DETENTS, angleAt, detentAt, detentMs, formatRemaining, turnBetween, wedgePath } from "../src/dial-math"

test("angles run clockwise from twelve o'clock", () => {
  expect(angleAt(CENTER, CENTER - 100)).toBe(0)
  expect(Math.round(angleAt(CENTER + 100, CENTER))).toBe(90)
  expect(Math.round(angleAt(CENTER, CENTER + 100))).toBe(180)
  expect(Math.round(angleAt(CENTER - 100, CENTER))).toBe(270)
})

test("a turn across twelve o'clock is the short way round", () => {
  expect(turnBetween(350, 10)).toBe(20)
  expect(turnBetween(10, 350)).toBe(-20)
  expect(turnBetween(90, 270)).toBe(180)
})

test("the wedge is empty at 0 and a closed disc at a full turn", () => {
  expect(wedgePath(0)).toBe("")
  expect(wedgePath(1).split(" A ").length).toBe(3)
  expect(wedgePath(0.75)).toContain(" 0 1 1 ")
  expect(wedgePath(0.25)).toContain(" 0 0 1 ")
})

test("detents step 10 s at first, then coarser further round", () => {
  expect(DETENTS).toBe(37)
  expect(detentMs(0)).toBe(0)
  expect(detentMs(1)).toBe(10_000)
  expect(detentMs(12)).toBe(2 * 60_000)
  expect(detentMs(13)).toBe(2.5 * 60_000)
  expect(detentMs(18)).toBe(5 * 60_000)
  expect(detentMs(19)).toBe(6 * 60_000)
  expect(detentMs(28)).toBe(15 * 60_000)
  expect(detentMs(29)).toBe(20 * 60_000)
  expect(detentMs(DETENTS)).toBe(60 * 60_000)
  for (let d of [0, 0.5, 7, 12.3, 20, 30.7, 37]) expect(Math.abs(detentAt(detentMs(d)) - d) < 1e-9).toBe(true)
})

test("time left rounds up to the second", () => {
  expect(formatRemaining(0)).toBe("00:00")
  expect(formatRemaining(1)).toBe("00:01")
  expect(formatRemaining(15 * 60_000)).toBe("15:00")
  expect(formatRemaining(59_001)).toBe("01:00")
})
