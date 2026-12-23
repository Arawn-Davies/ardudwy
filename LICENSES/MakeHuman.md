# MakeHuman character assets

The head, neck and hand geometry and their baked vertex colours in `src/npc/portraits.json` are derived from [MakeHuman community assets](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data). The [asset licence](MakeHuman-CC0.md) is CC0 1.0 Universal.

- HM08 base mesh in `3dobjs/base.obj` and the six young adult male and female morphs under `targets/macrodetails/`, originally by Manuel Bastioni and released under CC0 by Data Collection AB, Joel Palmius and Jonas Hauquier in 2020.
- The 2048 × 2048 diffuse maps `young_lightskinned_female_diffuse.png` and `young_lightskinned_male_diffuse.png` from [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html), credited to makehuman_system, CC0.

The game uses cropped, reoriented geometry with blended morphs, one subdivision pass on the head, texture samples baked into the vertices, and quantised positions and indices. No MakeHuman program code is included.
