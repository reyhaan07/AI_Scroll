# AI Scroll

Scroll and zoom with your hands, using any webcam or a phone's front camera. The video is processed on the device and never leaves it.

![The desktop app following a hand](docs/desktop.png)

## What to do with your hands

There is no single fixed gesture. The app looks at how your hands move, with one hand or two.

| To | Do any of these |
| --- | --- |
| Scroll | Move your hand up or down, or flick your fingers. The faster the flick, the further it goes. |
| Zoom in | Hold thumb and finger together for a moment and spread them, open a closed hand, or move two hands apart |
| Zoom out | Pinch in, close your hand, or bring two hands together |
| Stop a fast scroll | Close your hand |
| Repeat | Bring your hand straight back and go again. The way back is ignored. |

By default the page follows your hand, as on a phone: hand up moves down the page. Settings can reverse this.

## What works where

| | Controls other apps | Notes |
| --- | --- | --- |
| Windows, Mac | Yes | Acts on the app under the mouse pointer. On a Mac, zoom uses Cmd + and Cmd −, which go to the app in front. |
| Linux | Yes, on X11 | On Wayland only some apps can be controlled. |
| Android 8 or newer | Yes | Needs its accessibility service turned on, so it can swipe and pinch for you. |
| iPhone, iPad | No | Apple does not let one app control another. The web version runs in Safari with its own practice page. |

## Get the apps

Every pull request and every change to `main` builds them. Open the latest run under **Actions**, then **Build**, and download `windows`, `mac`, `linux` or `android`.

The apps are not signed with a paid certificate yet, so the first start shows a warning:
- **Windows:** choose *More info*, then *Run anyway*.
- **Mac:** try to open the app once, then choose *Open Anyway* in System Settings > Privacy & Security. Allow the camera and Accessibility when asked.
- **Android:** allow installing from your browser or file app. If the accessibility setting is restricted, open App info for AI Scroll, tap the menu, and choose *Allow restricted settings*.

## Run it from the code

You need Node.js 22 or newer.

```sh
cd web && npm install && npm run dev       # in a browser
cd desktop && npm install && npm start     # desktop app (install web first)
cd android && ./gradlew installDebug       # Android phone plugged in, needs the Android SDK
```

## How it is built

| Folder | What it is |
| --- | --- |
| `web/` | The gesture engine (`src/engine.js`), the skeleton window and the practice page. Also runs on its own in a browser. |
| `desktop/` | Electron app. Shows `web/` and sends scrolling and zooming to the system. |
| `android/` | Kotlin app with its own port of the engine, so it can run behind other apps. |
| `assets/` | Google's MediaPipe hand model (Apache 2.0), used by all three. |
| `fixtures/` | Recorded hand movements. The Android engine must give the same results as the web one. |

After changing `engine.js`, run `npm run fixtures` in `web/` and make the same change in `GestureEngine.kt`.
