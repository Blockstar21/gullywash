# Gullywash (working title)

An original kart racer for phone, computer, controller and VR headset. Plain ES modules and three.js, no build step. Serve the folder and open `index.html`.

## What is in it
- **Course:** Hollow Rock Harbor (`js/track.js`), one lap of about 2.1 km: Front Street, The Oaks, Hollow Rock (the road climbs the wall and crosses the roof), Lamp Hill, The Leap (glide), Below the Boats (under water), Fishhook Beach. Two forks: a low road through the rock and the Marsh Boards.
- **Racing:** 12 karts, three speeds, drift boosts in three steps, tricks, boost pads, sand dollars, eight items (`js/race.js`). Time trial with three hot sauces.
- **Drivers:** `js/cast.js` holds each one's stats, one strength only they have (`perk`), horn and celebration. Six are people and six are creatures (`kind`): a gator, an old pelican, a black bear, a marsh hare, a blue crab and a catfish. Looks are in `tools/looks.js`, creature heads, tails and hands in `tools/creatures.js`, kart emblems in `js/charm.js`. `mood` is how a creature's head moves when it wins or is hit.
- **VR:** `js/vr.js`. You sit in the kart, hold the wheel, take the item from the brass cup and throw it. Comfort: the seat never rolls or spins with the kart, the view narrows in hard turns, and "Upside-down road: Off" sends you by the low road.
- **Saves:** on the device now; in the player's account once `game-accounts/firebase-config.js` is filled in.

## Files
| File | Job |
|---|---|
| `js/main.js` | loading, menus to race to results, cameras, frame loop |
| `js/race.js`, `js/track.js` | the rules and the road, no graphics (can run in Node) |
| `js/show.js`, `js/fx.js`, `js/charm.js` | karts, items, sparks and spray on screen |
| `js/world.js`, `js/props.js`, `js/look.js`, `js/stage.js` | harbor, props, light and water, drawing |
| `js/model.js` | karts and drivers, joints, faces |
| `js/ui.js`, `js/hud.js`, `css/style.css` | menus and race display (menus are lists, shared by page and headset) |
| `assets/tex/` | every painted surface: road pictures laid in metres, and one stack of small tiles (wood, leather, cloth, tread, bark, leaves, brick...) that karts, drivers and scenery share |
| `js/lite.js`, `js/pack.js` | the light picture for headsets: the same painted tiles with their light painted in, light worked out per corner, one still sun shadow, scenery joined in blocks, rivals drawn together |
| `js/input.js`, `js/vr.js`, `js/audio.js`, `js/save.js` | controls, headset, sound, progress |

## Adding later
- **A course:** write another function like `harbor()` in `js/track.js`, add it to `COURSES`. `js/world.js` is still written for the harbor and needs its own scenery builder per course.
- **Cups, battles:** `Race` takes `laps`, `grid`, `speed` and the driver list, so a cup is a list of races and a points table.

## Making the art again
`tools/` needs `npm i three meshoptimizer playwright-core @sparticuz/chromium @napi-rs/canvas`.
`bake-drivers.mjs [id]`, `bake-karts.mjs`, `bake-props.mjs`, `ui.mjs` (portraits, item pictures), `icons.mjs`, `share.mjs`.
`python3 tools/paint.py [name...]` (numpy, Pillow) paints `assets/tex/`: a road name or a tile name paints just that one, no name paints all. It leaves `m-*.webp` files behind, the single tiles the stack is put together from; they are not needed by the game. Tile order is `LAYERS` in `js/lite.js`, the same as in `paint.py`. Never work out a slope from a noise pattern on screen (`dFdx` of a height): it covers everything in dots. Use a painted slope and `tilt()`.
`tools/face.js` presses each driver's resting expression into the head and paints skin, brows, stubble and eyes for that head (settings per driver in `tools/looks.js`); `tools/glove.js` builds the gloves closed round the rim. `-s.webp` faces are the small ones for headsets and rivals.
`tools/creatures.js` grows each creature from smooth shapes (`skin()` in `tools/glove.js`), paints it point by point into the driver's face picture, and grows a plainer one for the distance (`LOW`). Their hands come from `glove()` with options: claws, webbing, pincers, feathers. Scales, fur and feathers are tiles in the stack. Old driver names in a save are mapped in `js/save.js`.
`tools/hands.mjs` takes pictures of the driver's hands in the headset: straight, full left, full right, reaching, holding.
`TAG=name node tools/play.mjs tools/spots.mjs` takes pictures of the headset spots as a phone or computer shows them.

## Checks
- `sh tools/fair.sh`: 48 computer races at all speeds; looks for stuck karts and unfair drivers.
- `node tools/play.mjs tools/controls.mjs` (and with `TOUCH=1`): keys, touch, controller, and that nothing drives itself.
- `sh tools/xr.sh`: the headset code in a pretend headset. Both eyes must be drawn. Run it before every push that touches drawing. In a headset never call `setRenderTarget(null)`: it blacks out both eyes.

## Headsets

- The target is the original Quest at 72 frames a second. `headset()` in `js/lite.js` picks the setting: 1 for the original Quest, 2 for later headsets, 0 for phones and computers, which never use the light picture. Force it with `?hs=1`, `?hs=2` or `?hs=0`.
- `TAG=name sh tools/headset.sh` prints what a frame costs at eleven spots and saves pictures (`MODEL='Quest 3'` for the later setting). On the original Quest setting, both eyes together stay near 175 draws and 490K triangles or less, and no shader may be built once a race has started.
- The seat stays still: no road rattle or landing squash on the kart you sit in, because your head does not feel it.
- `MODEL=Quest sh tools/xr.sh` runs the headset checks as the original Quest.
- All of this is checked in a pretend headset only. Real frame rate needs a real headset.

## Rules
- `SAVE_ID` in `js/title.js` must never change.
- `LIVE` in `js/title.js` turns on the Share button. Turn it on only when the site is public.
- Everything is our own: names, drivers, karts, items, course, music and look.

## Credits
three.js (MIT, `lib/three-LICENSE.txt`). Driver bodies start from MakeHuman's CC0 base mesh (`assets/people-LICENSE.txt`). Fonts Bevan and Barlow Semi Condensed (SIL OFL, `fonts/`).
