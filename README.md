# Kitchen Timer

A wind-up kitchen timer in a SolidRT window. Turn the dial to set it, up to
an hour; the red wedge shows the time left. The steps get coarser as the dial
turns: 10 seconds for the first two minutes, then 30 seconds, a minute and
five minutes.

<img src="docs/screenshot.png" alt="The timer on a phone, the dial set to 3 minutes" width="300">

> This is a demo application for [SolidRT](https://solidrt.com). It
> exists to show what SolidRT can do, and building it is how SolidRT itself
> gets tested and pushed forward: gaps found here become fixes upstream.

## Download

An Android (arm64) APK from the [latest release](https://github.com/antoinevanwel/kitchen-timer/releases/latest):
[kitchen-timer-android-arm64.apk](https://github.com/antoinevanwel/kitchen-timer/releases/latest/download/kitchen-timer-android-arm64.apk)

The APK is signed with a development key. Allow installs from unknown
sources to sideload it.

Releases are built by [.github/workflows/release.yml](.github/workflows/release.yml)
when a `v*` tag is pushed.

## Development

```sh
bun install
bun run dev       # run the app
bun run android   # also run it on a connected Android device
bun run check     # typecheck
bun run test      # tests
```

## Layout

- [src/index.tsx](src/index.tsx): the screen - readout, dial, hints, Snooze button, and the beeps when the app rings itself
- [src/dial.tsx](src/dial.tsx): the dial, drawn with `d-*` primitives, turned by drag in detents
- [src/dial-math.ts](src/dial-math.ts): dial geometry, the time scale and formatting, with no runtime imports
- [src/timer.ts](src/timer.ts): the timer state, and how it follows wakes from the OS
- [src/alarm.ts](src/alarm.ts): the alarm as the OS holds it - the end time in a file, a timed notification through `flux:notify`
- [src/background.ts](src/background.ts): the background entry, which handles the notification's Stop and Snooze buttons without opening the window
- [tests/](tests/): `bun run test`

## The alarm

The end time is saved to `timer.json` in the app's storage and handed to
the OS as a timed notification of the alarm kind, so the timer keeps
working when the app is closed or killed. On Android it rings with the
alarm sound and has Stop and Snooze (one minute) buttons. When the alarm
goes off with the app on screen, the app beeps by itself instead.

On Android, an exact alarm needs the `USE_EXACT_ALARM` permission, listed
in [package.json](package.json). Without exact alarms the alarm may ring
late, and the app shows a hint that asks for them. Where notifications are
unavailable or denied, only the open app can ring, and the app says so.

## Debug commands

In development the app registers a `ringing` debug command, which returns
whether the alarm is ringing and whether the app is ringing it itself.
Over MCP: `call_debug  name: "ringing"`.

## Building

`bun run pack` builds a standalone executable in `dist/`;
`bun run pack --apk` builds an Android APK.

## License

Kitchen Timer is under the [MIT license](LICENSE).
