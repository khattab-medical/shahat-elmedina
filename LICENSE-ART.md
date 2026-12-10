# Third-party art and code licences

## 3D models — Kenney (CC0 1.0 Universal)

All `.glb` files in `models/` come from Kenney's asset packs, released under
**CC0 1.0 Universal (public domain dedication)**.

| Pack | Files used | Source |
| --- | --- | --- |
| City Kit (Commercial) | buildings, skyscrapers, low-detail blocks | https://kenney.nl/assets/city-kit-commercial |
| City Kit (Roads) | road tiles, crossings, sidewalks | https://kenney.nl/assets/city-kit-roads |
| Car Kit | sedan, hatchback, SUV, taxi, van, truck, police | https://kenney.nl/assets/car-kit |
| Nature Kit | trees, bushes, plants | https://kenney.nl/assets/nature-kit |
| Mini Characters | 11 animated characters (idle, walk, run, sit, …) | https://kenney.nl/assets/mini-characters |

Licence text: https://creativecommons.org/publicdomain/zero/1.0/
Kenney's own note: "Assets are free to use in commercial and non-commercial
projects; crediting Kenney is appreciated but not required."

The GLB conversions used here were downloaded from the public mirror
`codepawl/kenney-glb` (Hugging Face dataset), which republishes Kenney's CC0
assets. No attribution obligation applies; this file records provenance anyway.

## Code libraries

| Library | Version | Licence | File |
| --- | --- | --- | --- |
| three.js | 0.169.0 | MIT | `vendor/three.module.min.js`, `vendor/addons/*` |
| mqtt.js | 5.x (browser build) | MIT | `vendor/mqtt.min.js` |

Both are unmodified upstream builds, vendored so the game runs with no build
step and no CDN dependency.

## Game code

`index.html`, `style.css`, `game.js`, `net.js`, `renderer3d.js` — original work
for this project.

## Sound

No third-party audio files are shipped. Every sound in the game is generated in
the browser with the Web Audio API at run time (one shared noise buffer, filtered
and shaped for the street bed, footsteps, tyres, engines, horns and the event
chimes). The music bed is a slow four-chord pad built from triangle oscillators.

Why: it keeps the download at zero extra kilobytes on a phone, and there is no
sample licence to track. If real recordings are added later (CC0 packs such as
Kenney's audio sets, or CC0 files from Freesound), record the pack name, author,
licence and source URL here before shipping them.

## Recorded sound (audio/*.ogg)

Five short mono Opus files, cut down from Wikimedia Commons recordings and
re-encoded for the web (24 kHz mono, 32-40 kbps). Each is credited here with its
licence and source; the trimmed files stay under the same licence as the
original, which for the CC BY-SA files means the audio file itself is shared
alike.

| file | source | author | licence |
| --- | --- | --- | --- |
| audio/horn.ogg | File:Car Horn.wav, Wikimedia Commons | 15HPanska_Ruttner_Jan | CC0 1.0 |
| audio/pass-horn.ogg | File:Speeding-car-horn doppler effect sample.ogg, Wikimedia Commons | Magickallwiz | CC BY-SA 3.0 |
| audio/amb-city.ogg | File:Ambient sound city street Berlin 2026-05-17.oga, Wikimedia Commons | SchlurcherBot | CC BY-SA 4.0 |
| audio/coin.ogg | File:Coins dropped in metallic moneybox 0.ogg, Wikimedia Commons | ezwa | Public domain |
| audio/step-ground.ogg | File:Footstep on Gravel (Gravity Sound).mp3, Wikimedia Commons | Gravity Sound | CC BY 4.0 |

Full source URLs are on each file's Commons page
(https://commons.wikimedia.org/wiki/<file name above>).

Everything else in the sound design is still generated in the browser at run
time: the engine tones for nearby cars, tyre whoosh, footsteps on asphalt and
pavement, the event chimes other than the coin, and the music pad. Those are
marked in the code and are the next candidates for real recordings.

## More recorded sound (audio/*.ogg, from OpenGameArt)

Cut, re-pitched where noted and re-encoded to Opus mono 24 kHz.

| file | source | licence |
| --- | --- | --- |
| audio/engine-idle.ogg | "Engines - Startup, Idle & Rev" (6 s cut of 090913-009), opengameart.org/content/engines-startup-idle-rev | CC-BY-SA 3.0 (share-alike) |
| audio/step-stone-1/2.ogg | Fantozzi's Footsteps, opengameart.org/content/fantozzis-footsteps-grasssand-stone | CC0 |
| audio/step-asphalt-1/2.ogg | same pack, slowed 14% and low-passed to sound heavier | CC0 |
| audio/market-chatter.ogg | "Crowd Shouting/Speaking Ambience", opengameart.org/content/crowd-shoutingspeaking-ambience (first 20 s) | CC0 |
| audio/thud.ogg | "Metal Impact Sounds" thud2.wav, opengameart.org/content/metal-impact-sounds | CC0 |
| audio/hospital-room.ogg | "Air conditioner hum (Gravity Sound).wav", Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Air_conditioner_hum_(Gravity_Sound).wav — 12 s cut, low-passed, mono 24 kHz Opus. Author: Gravity Sound. Plays under the hospital screen and faintly at the hospital door. | CC BY 4.0 (attribution required) |

## Ideas taken from open-source projects

These are design ideas learned by reading another project's code. No source
file was copied into this game; the code here was written for it.

- **IsoCity** (github.com/amilich/isometric-city, MIT, ~2.4k stars): the
  pedestrian "socializing" state, where two people who stop near each other
  turn and talk for a few seconds and then go their way. Rebuilt here as
  `tryChat` / `streetChatTick` in `game.js`, with our own bubble lines.
  Also noted: their traffic system has no pedestrian phase at all (green,
  yellow, green, yellow), so our all-red walking window stays as it is.
- **IsoCity** again (same repo, MIT): (1) lit windows chosen from a seeded
  function of the building's position (`lightingSystem.ts` `pseudoRandom`), so
  every player sees the same lit windows; (2) a coloured glow on service
  buildings at night, here a soft pulsing red beacon on the hospital. Rewritten
  for our 3D renderer in `renderer3d.js`; no code or art copied. Their art is
  2D sprite sheets for an isometric canvas and does not fit our 3D city, so none
  of it is used.
