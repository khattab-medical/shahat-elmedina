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
