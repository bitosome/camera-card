# Changelog

## 1.10.0 — 2026-12-30

- Space Hub look: the recording player has 16px corners with matching buttons inside, and the Play button uses the theme's text colour for the accent. The buttons over the video stay round.
- Uses `@bitosome/ha-card-ui` 1.14.0.

## 1.9.0 — 2026-12-26

- New listen button: turns the live camera's sound on and off without restarting the
  stream. Live view still starts muted, and a stream without sound disables the button.
- New talk button: speaks through the camera. It appears on UniFi Protect cameras with a
  speaker when the new UniFi Protect Talkback integration is installed, and needs Home
  Assistant opened over HTTPS. The microphone is released whenever talking stops, the
  camera changes, recordings open, the page is hidden or Home Assistant disconnects.
- Both buttons can be hidden or given other icons in the visual editor. Existing cards
  get them without a configuration change.

## 1.8.1 — 2026-11-07

- Fullscreen no longer shows a thin line down the left edge (and along the top) on
  phones. The card itself fills the screen, so Home Assistant's card border stayed
  around the stream; the card now drops its border, rounded corners and shadow while
  fullscreen.

## 1.8.0 — 2026-11-03

- Bundles shared UI 1.6.0 and renders the view controls, PTZ presets, zoom reset,
  camera arrows and status messages with its shared media overlay, so the printer
  card's camera stream shows exactly the same buttons, sizes and spacing.
- The fullscreen button exits fullscreen again on desktop. Inside Home Assistant the
  browser only reports the outermost dashboard element as fullscreen, so the card
  did not recognise its own fullscreen and ignored the second press. It now resolves
  the real owner through nested shadow roots and no longer uses `screenfull`.
- Fullscreen keeps the minimised card's top-right button row, button size and 8px
  spacing at any width, with presets in the bottom row, instead of switching to
  percentage positions on wide screens. Only the insets grow for notches and the
  home indicator. Percentage positions still apply to non-fullscreen cards wider
  than 600px.

## 1.7.0 — 2026-11-03

- Bundles `@bitosome/ha-card-ui` 1.4.0 and uses its shared status colours,
  pending indicator and Home Assistant number formatting.
- PTZ presets show a pending indicator while the move is requested and announce
  it as busy. The selected preset is exposed as pressed and gets a ring, so it is
  no longer shown by colour alone.
- Hover styling only applies on devices that can hover and uses a darker scrim
  instead of the "on" fill, so a toggle switched off by tapping no longer looks on.
  The focus ring stays visible on active buttons, and a focused selected preset
  adds a dark band inside its ring so focus is distinct from the selection.
- Fullscreen controls read Home Assistant's safe-area insets as well as the
  browser's. Navigation arrows, the zoom indicator, the mobile control and preset
  rows and the recording player now also keep clear of side and bottom insets.
- Recording playback failures are announced as alerts. Error, warning and live
  colours follow the theme through the shared status colours instead of private
  fallbacks.
- The zoom indicator formats its scale with the Home Assistant number format,
  for example `2,0×` in German.
- The visual editor's move and remove buttons have 44px touch targets and use
  the shared drag icon.
