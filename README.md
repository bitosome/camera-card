# Camera Card

A small Home Assistant dashboard card for live camera streams, UniFi Protect
recordings, and PTZ presets.

![Illustrated camera layout](docs/camera-layout.svg)

Illustration of the live view and controls; no private camera footage.

## Features

- SD by default, with explicit switching to the configured HD stream.
- Per-camera UniFi Protect recording playback with a mobile-friendly custom player,
  full-day seeking, and continuous short-clip playback.
- Live sound on request; the camera always starts muted.
- Talking through a UniFi Protect camera's speaker, with a small companion integration.
- Reorderable camera navigation.
- Fullscreen with a dedicated active/exit icon and a mobile fallback.
- Customizable icons, button size, and percentage-based positions.
- Per-camera UniFi Protect PTZ preset rows with persistent active highlighting.
- Reorderable presets with an explicit name and icon for every preset.
- Native Home Assistant forms and selectors throughout the visual editor.

## Requirements

- Home Assistant 2026.8 or newer.
- UniFi Protect integration for PTZ preset controls.
- For talking: Home Assistant 2026.12 or newer opened over HTTPS, and the
  [UniFi Protect Talkback](https://github.com/bitosome/ha-protect-talkback) integration.

## Installation

1. Add this repository to HACS as a custom **Dashboard** repository.
2. Install **Camera Card**.
3. Refresh the browser when HACS asks.
4. Add a manual card with a main camera entity:

```yaml
type: custom:camera-card
cameras:
  - camera_entity: camera.example
```

Open the dashboard editor to configure the rest visually.

## Visual editor

### Camera streams

For every camera, choose:

- Camera name.
- SD/default stream entity (choose the lower-resolution entity).
- Optional HD stream entity.

Drag camera rows or use the arrow buttons to change navigation order.

**Live playback** defaults to **Automatic (Home Assistant)**, preserving HA's
native WebRTC/HLS selection. **WebRTC only (skip HLS)** uses HA's native WebRTC
player without opening an HLS stream. Choose it when WebRTC works but HA's HLS
worker fails, such as the RTSPS opening failures observed with HA 2026.10.0.

```yaml
focused:
  live_transport: webrtc
```

WebRTC-only requires a stream-enabled entity, an HA WebRTC provider, and a browser
that supports the camera's codec. It deliberately does not fall back to HLS or
snapshots. Native playback errors remain visible. There is no separate refresh
button; switching SD/HD selects the corresponding native stream. Camera navigation
and reopening the card return to the default stream.

An unavailable entity with streaming support may still have a working WebRTC
path. In this mode the card attempts playback and shows an HA availability warning
only until the player reports video. Working video has no status text overlay;
native playback errors remain visible. It never changes or fabricates the entity
state. Restored entities and
unavailable entities without streaming support stay unavailable. This is a
playback workaround, not a repair of HA's HLS worker or of offline cameras.
Other HLS clients, stream preloading, camera recording services, or incompatible
browsers can still be affected by the underlying backend problem.

### Overlay controls

The listen, talk, HD, recording, and fullscreen controls each provide:

- Show/hide toggle.
- Normal icon.
- Active/return icon.

The controls share one row layout:

- Horizontal row center (`0`–`100`).
- Vertical position (`0`–`100`).
- Spacing between buttons (`0`–`100`).

The complete row is constrained as a group, preserving equal configured spacing while
keeping every icon inside the camera surface.

Position fields can be emptied while typing. Values are interpreted as percentages of
the camera surface on cards wider than 600px. Narrower cards and fullscreen always use
the compact top-right row of the shared `@bitosome/ha-card-ui` media overlay: buttons
8px from the edges and 8px apart, with presets in a bottom row. The fullscreen active icon exits fullscreen
when clicked, including when the browser requires the mobile fallback.

### Listening

The listen button turns the sound of the live stream on and off. Nothing restarts, so
the picture does not blink. Every stream starts muted: changing camera or quality, opening
recordings, or leaving the dashboard mutes it again, because browsers may refuse to start
a stream that already has sound. The button is disabled when the playing stream has no
sound.

### Talking

The talk button sends this device's microphone to the camera's speaker until it is
pressed again. It appears only when all of this is true:

- The [UniFi Protect Talkback](https://github.com/bitosome/ha-protect-talkback)
  integration is installed. Home Assistant itself cannot send live audio to these cameras.
- The SD/default entity belongs to a UniFi Protect camera with a speaker.
- You are allowed to control that camera entity.

Browsers and the Home Assistant apps give access to the microphone only over **HTTPS**.
On a plain `http://` address the button explains this instead of starting. The first use
asks for microphone permission.

The microphone is released as soon as talking stops. That also happens when you change
camera, open recordings, leave the dashboard, hide the page or lock the phone, and when
Home Assistant disconnects. It never turns back on by itself. Changing quality or sound
does not interrupt talking. One person can talk through a camera at a time.

### Recordings

The recording button is available on every configured camera. Opening it starts with
the most recent five minutes and provides:

- One full-day timeline for the selected calendar date, from midnight to midnight in
  Home Assistant's timezone.
- Play/pause, mute, and previous/next 10-second controls.
- Playback speed selection from `0.5×` to `2×`.
- A calendar control immediately before **Live** for selecting a date. Selecting a
  date starts playback at the beginning of that day.
- Previous-day and next-day buttons, with future days disabled.
- Automatic playback of the following clip, avoiding the long wait and very large
  download produced by a single lengthy UniFi export.
- On the current day, the future portion of the timeline is gray and cannot be
  selected. Unavailable recording ranges reported while browsing older footage are
  marked with a striped gray segment.
- A dismissible recording-unavailable message contained inside the player instead of
  overlapping its controls.
- A **Live** button that returns to the camera stream.

The card deliberately replaces browser-native video controls so mobile browsers do
not add a second, clip-relative scrubber. Seeking loads only the required short clip
instead of a large export.

Displayed timestamps and calendar values follow Home Assistant's selected language,
12/24-hour preference, date order, and local/server timezone setting.

Playback uses Home Assistant's authenticated UniFi Protect video endpoint; camera
credentials never reach the card. The UniFi Protect integration must use **Full
access** connection mode because API-key-only entries do not expose recorded media.

### Preset controls

Each preset row selects:

- The camera on which the row appears.
- The UniFi Protect PTZ device that receives the action.
- Row center, vertical position, and spacing between icons.

Every preset has its own **Preset name** and **Preset icon**. The name must
exactly match the preset name in UniFi Protect. Presets can be reordered by
dragging or with the arrow buttons.

Preset buttons call:

```yaml
action: unifiprotect.ptz_goto_preset
data:
  device_id: <selected UniFi Protect device>
  preset: <configured preset name>
```

## Complete configuration example

```yaml
type: custom:camera-card
cameras:
  - camera_entity: camera.driveway_medium
    title: Driveway
    live_provider: ha
    dependencies:
      cameras:
        - focused_camera_1_hd
  - camera_entity: camera.driveway_high
    id: focused_camera_1_hd
    title: Driveway HD
    live_provider: ha
    capabilities:
      disable_except:
        - substream
focused:
  button_size: 34
  controls:
    x: 90
    y: 8
    spacing: 8
  listen:
    enabled: true
    icon: mdi:volume-off
    active_icon: mdi:volume-high
  talk:
    enabled: true
    icon: mdi:microphone-off
    active_icon: mdi:microphone
  substream:
    enabled: true
    icon: mdi:high-definition
    active_icon: mdi:standard-definition
  recording:
    enabled: true
    icon: mdi:history
    active_icon: mdi:video
  fullscreen:
    enabled: true
    icon: mdi:fullscreen
    active_icon: mdi:fullscreen-exit
  preset_groups:
    - camera: camera.driveway_medium
      device_id: unifi-protect-device-id
      x: 50
      y: 88
      spacing: 12
      presets:
        - name: Home
          icon: mdi:home
        - name: Carport
          icon: mdi:car
```

## License

[MIT](LICENSE)

## Shared presentation

The focused camera UI bundles the pinned [`@bitosome/ha-card-ui`](https://github.com/bitosome/ha-card-ui) 1.14.0 package. Its `src/shared` paths are compatibility re-exports, not copied implementations. Version 1.5.5 bundles the shared library while preserving media-specific controls. The shared foundation aligns button shapes,
MDI dismissal, keyboard focus and reduced motion with the card family. Camera
and playback controls have at least 44px touch targets; configured button sizes
are clamped to that accessible minimum. Video remains a high-contrast media
surface, with its existing streaming and recording semantics unchanged.

Version 1.5.3 keeps recording controls in two rows on narrow cards and leaves
all playback actions reachable at 320px, including Return to live. The timeline
and date picker retain 44px targets, and long recording notices scroll without
covering the top controls. Live video sizing is unchanged.

For the responsive playback regression fixture, build the card, serve the
repository locally, and open `tests/fixtures/focused-playback.html`. It checks
320px, 390px, 480px and 760px cards, a narrow card in a desktop viewport, and a
long notice and landscape fullscreen for clipping, overlap and undersized controls.

## Mobile controls and fullscreen

On cards up to 600px wide, PTZ presets use a centered horizontal row with fixed
44px-or-larger targets. Long rows scroll horizontally; desktop percentage positions
remain configurable for wider cards. Fullscreen keeps exactly the minimised card's
button row, button size and spacing at any screen width; only the insets grow to
clear notches and the home indicator. The printer card renders the same shared overlay. In recordings mode the navigation, view controls and timeline
are below the video, allowing the card to grow instead of covering the footage.

In fullscreen, pinch with two fingers to magnify the stream locally (1–5×), then
drag to pan. The zoom indicator resets to 1× when pressed. Exiting fullscreen,
changing camera, changing quality or switching live/recordings resets the zoom.
Both this card and the printer card use the shared `@bitosome/ha-card-ui` media
controllers for zoom, native-fullscreen ownership, in-place viewport expansion and loading HA stream elements. The same player stays mounted. On iOS, the fullscreen button expands the feed to the viewport with no modal header; press it again or Escape to return. Supported browsers promote the existing card into the top layer, preventing dashboard clipping. Focus and page scrolling are restored on exit.
This is digital viewing only and never sends PTZ commands. Normal dashboard
scrolling remains available outside fullscreen. Touch behavior is supported in both
native fullscreen and the iOS viewport fallback.
