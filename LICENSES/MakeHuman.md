# MakeHuman character assets

Two files are derived from [MakeHuman community assets](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data). The [asset licence](MakeHuman-CC0.md) is CC0 1.0 Universal.

- `src/npc/portraits.json`: the head, neck and hand geometry and their baked vertex colours.
- `src/npc/body.json`: the player's body from the jaw to the ankles, for both sexes and five builds, and how far each point moves with each joint. Written by `scripts/body/make_body.py`.

What they're made from:

- HM08 base mesh in `3dobjs/base.obj`, originally by Manuel Bastioni and released under CC0 by Data Collection AB, Joel Palmius and Jonas Hauquier in 2020.
- The young adult male and female morphs under `targets/macrodetails/` (for the body, with the muscle and weight morphs that make the five builds), under the same release.
- For the head's and hands' colours, the 2048 × 2048 diffuse maps `young_lightskinned_female_diffuse.png` and `young_lightskinned_male_diffuse.png` from [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), credited to makehuman_system, CC0.

The game uses cropped, reoriented and reposed geometry with blended morphs, subdivided or smoothed, and quantised positions and indices. The body's chest, seat and groin are relaxed to a plain form: it's what clothes are cut from. No MakeHuman program code is included.
