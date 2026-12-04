# Footsteps of Spring for iPhone

A native SwiftUI app that runs the game from `../restoration-game` in a `WKWebView`.
The web files are bundled as a folder reference, so the game has one source of truth.
Edit it there and rebuild.

What the app adds over the web version:

- **Haptics through Core Haptics.** Safari on iPhone has no vibration API. Holding a plant plays a low rumble that swells, with root-snap ticks that speed up toward the end. Bigger plants rumble stronger and deeper. Pulling one free gives a pop, a thud, and a crumble of soil. Tapping to identify gives a light tick.
- **Saves to a file** in Application Support, rather than relying on web storage.
- Full screen with the safe area respected, portrait on iPhone, light appearance, and ambient audio that mixes with your music and respects the silent switch.

## Run it on your iPhone

1. On a Mac with Xcode 15 or later, open `ios/FootstepsOfSpring.xcodeproj`.
2. Select the **FootstepsOfSpring** target, then **Signing & Capabilities**. Choose your Team; a free Apple ID works. If Xcode says the bundle identifier is taken, change it to something unique, such as `com.<yourname>.FootstepsOfSpring`.
3. Plug in your iPhone (or pick it over Wi-Fi), select it as the run destination, and press **Run** (⌘R).
4. The first time, on the phone, go to **Settings → General → VPN & Device Management** and trust your developer certificate. Also turn on **Developer Mode** if iOS asks.

With a free Apple ID the app expires after 7 days; re-run from Xcode to refresh it.
A paid developer account ($99/yr) lasts a year and allows TestFlight and the App Store.

Haptics only work on a real device, not in the Simulator.

## CI

`.github/workflows/ios-build.yml` builds the app for the Simulator on every change to `ios/` or `restoration-game/`, launches it, and uploads a screenshot.
