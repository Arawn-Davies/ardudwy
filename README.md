# Ardudwy (working title)

An open-world sandbox game set on the coast of Ardudwy, Gwynedd, built from
open geodata and playable in a desktop browser. The world runs along the A496
and the Cambrian Coast line from Llanbedr and its airfield, through Llandanwg,
Llanfair and Harlech, past Ynys and Talsarnau, over Pont Briwet to
Penrhyndeudraeth and Minffordd, and along the Cob to Porthmadog: the real
terrain from 1 m LiDAR, its roads, railway, buildings, woods and water.

The design is in `docs/superpowers/specs/`.

## Building

You need Docker, Node and npm. Nothing else is installed on your machine;
the geodata tools run in a container. Step-by-step instructions for
Windows, macOS and Linux, with the snags on each, are in
[docs/building.md](docs/building.md).

```sh
# 1. Download the source data (about 200 MB, cached in data/cache/)
docker compose run --rm pipeline python -m ardudwy_pipeline fetch

# 2. Build the world into public/world/, then its place names and railway
docker compose run --rm pipeline python -m ardudwy_pipeline build
docker compose run --rm pipeline python -m ardudwy_pipeline places
docker compose run --rm pipeline python -m ardudwy_pipeline railway

# 3. Run the game
npm ci
npm run dev
```

Then open the address Vite prints. Click the view to look around; W A S D
move, Shift is fast, Esc releases the mouse. You start flying (Space and C go
up and down; the free camera eases up to speed and drifts to a stop); press F to drop to the ground and walk (Shift runs, Space
jumps), and F again to fly. The ground and the sea are solid.

A car is parked beside you the first time you walk; V brings it to you again.
E gets in when you are next to it and out again. Driving, W and S accelerate
and brake or reverse, A and D steer, and Space is the handbrake. The car is a
simple model that follows the terrain and feels the slope; it is not yet a
full physics simulation. It does 90 mph flat out on a level road and takes
about 12 seconds to reach 60. Off the road it has half the grip and far more
drag, so it is slower and gives up on hills it would climb on tarmac, and
nothing drives up a cliff.

A car you jump out of keeps rolling until it stops, and still hits people
and walls on the way. You can see yourself at the wheel through the glass.

The game saves itself every couple of seconds in the browser, so a refresh
puts you back where you were (an address with ?e= and n= starts you there
instead).

Packets lie about the streets: walk over one to pick it up. T chooses what
to take from what you carry and G takes it: cannabis, cocaine, speed, MDMA,
ketamine, heroin, LSD or magic mushrooms. Each has stylised effects of its
kind on your speed, the damage you take, healing, aim and the view, and many
wear off into a come-down or withdrawal. Doubling up or mixing costs health.
Sanity runs down once you have gone two minutes without anything working;
a dose lifts it (the stronger, the more), it holds while the dose works, and
the come-down knocks a little off and lets it slip. Low sanity sways and
greys the view and spoils your aim, and at none you black out. Taking anything where the police can
see is a crime.

About one person in thirty is a dealer, in a dark hoodie and grey joggers.
Each works a street corner of their own, standing just off a junction and
watching it; scare one off and they drift back once things are quiet. You
start a new game with £100.
Press E next to one to buy what they sell (cannabis £10 up to cocaine £50).
With no cash at all they give you one free, once every two minutes. Anyone
you knock out drops some cash (£5 to £40); walk over it to pick it up.

Light aircraft take off from Llanbedr airfield, about 5 km south, fly a
circuit over Harlech and the bay, and land again; three are about at a time.
One flight in a hundred dives on wherever you are.

On foot, C talks to whoever is next to you; they stop while you talk, and 1
to 4 choose your reply (C or Escape ends it). Locals greet you, tell you
where's worth seeing, might spare a pound or two, and may take offence;
dealers tell you what they have and sell it; police say whether you are in
trouble, and being rude to them is a crime. Drunk or high, you talk
differently and people notice: slurring after a few pints, telling everyone
you love them on MDMA, insisting the castle is breathing on LSD, and the
police will ask what you've taken.

The Cambrian Line runs through, where OpenStreetMap has it, from Tygwyn
through Harlech, Llandanwg and Pensarn to Llanbedr: ballast, sleepers and
rails, platforms, shelters and station signs. Two trains run it end to end
and back, slowing for each station, standing for twenty seconds and going
on. At a station, E boards a standing train (a ticket is £3.50; with no
money you ride anyway) and you get off at the next stop. Don't stand on the
line. The line, stations and trains are on both maps. `refresh-railway` and
`railway` in the pipeline refresh and write `public/world/railway.json`.

You can see into buildings through their windows: the walls have openings
where the windows are, the glass is clear up close and darkens with
distance, and the dozen buildings nearest you have their rooms furnished.

Cars leave the ground where it falls away faster than gravity could pull
them down: over a crest taken fast, off a wall or a cliff edge. In the air
the wheels do nothing; you land with a bump that takes some speed off, and
a hard landing hurts. 0 to 60 takes about eight seconds; 90 mph flat out.
While you drive, the kind and year of the car show under the mini-map.

Tyres have a grip limit: past it the front runs wide; the handbrake lets
the back step out into a slide; grass and mud slide where tarmac holds; and
the body leans in corners and dips under braking. You can't drive into the
sea, the lakes or the reservoir. Cars take damage from what they hit and
from hard landings, lose power past half-wrecked, smoke, and when wrecked
catch fire and go up; a big crash hurts the driver. V (or R3) always brings
a fresh car, even from inside a wreck. Go down and you're told what did it
("WASTED: Shot by the police") and come round on a street within a mile or
so of where you went down.

With photographed surfaces (high and ultra), walls, the castle, roofs, roads and the ground wear
photographed materials (CC0, from ambientCG; see public/textures/README.md)
with colour, roughness and relief that catches the light, laid on by world
position. Otherwise the world is textured without a single image file: grass and earth grain
on the ground, grit on the roads, coursed stone on the walls and the
castle, slate on the roofs, all made in code and laid on by world position,
fading out with distance so it never shows as a repeating pattern. Trees
have lumpy, leafy crowns in varied greens. The sky lights the world through
a reflection map rebuilt as the sun moves, and after dark lamps, lit
windows, headlights and the moon glow. The pause menu's Graphics section has five
presets (ultra low, low, medium, high, ultra) and every setting on its own:
render resolution (50% to 125%), render distance, shadows (off to ultra),
anti-aliasing, the night glow, sky lighting, how many nearby buildings show
their rooms, surfaces (plain, made-up detail or photographed) and tree
detail. Change one and the preset becomes custom; all are kept.

Knocked down, people go as ragdolls: thrown the way the blow came (a car,
a punch, a bullet), tumbling with arms and legs flailing, bouncing and
sliding to a stop sprawled on the ground, stopped by walls.

Guns carry ammunition: a magazine and spare rounds (the pistol starts with
12 and 36 more). An empty gun reloads by itself if there are spares; R
reloads (X on a controller with a gun in hand); picking up a gun you already
have gives you its ammo. The HUD shows what's left, as "Pistol 9/36".

God mode, in the pause menu, bends the rules while it's switched on:
infinite health, sanity or ammo, rapid fire, no car damage, the wanted level
held at any number of stars, time sped up, slowed or stopped, walking speed,
car power, traffic, fixed weather, the time of day, health, sanity and drink
set outright, every weapon, five of every substance, £1,000, sobering up,
repairing the car, and teleporting to any town, station or pub. It's kept
between visits.

The controls and the data credits live in the pause menu, not on screen.

On foot you can walk up a steep street but not a cliff (anything steeper
than about 48 degrees); kerbs and stairs are no trouble, and you can always
go down. V (or R3) always says where it has put your car: it tries either
side of you, ahead and behind for a spot that's clear and dry.

A wrecked car isn't replaced for nothing: V or R3 offers the garage's
terms: £30 to have it repaired and delivered to you, or £10 for the repair
and you collect it yourself from the beach car park (1, 2 or 3; A, X or B on
a controller).

The reservoir is private: no one else (walkers, police, traffic) ever goes
on its land. You hold the key to its gate, in the reservoir's boundary
wall where the access track meets it: E at the gate
unlocks it, opens it, shuts it and locks it, in turn, and you can only cross
onto or off the land through the open gate. Walk off leaving it open or
unlocked and you'll be reminded.

Walls, fences and hedges are solid, as are tree trunks, lampposts, the
things outside front doors and station shelters: you and your car stop
against them and slide along them. Where the map has a wall across a road,
that stretch is left open so the road stays drivable.

### Getting about

- **On foot:** WASD, Shift to run, Space to jump. E uses what's in front of
  you: a door, your car, a bicycle, your aircraft, a train, or a car in the
  traffic (taking someone's car is a crime if it's seen).
- **Your car:** V (or R3) brings it to you on the nearest road.
- **Bicycles** (blue on the map): E to get on and off.
- **Your aircraft**, at Llanbedr airfield: W/S throttle, the
  arrow keys pitch (down lifts the nose), A/D roll (and steer on the ground),
  Z/X rudder; the triggers and left stick on a controller. Take off past about
  55 knots; land gently, wings level. E climbs out once it's stopped; in the
  air, E bails out under a parachute and the aircraft flies on until it crashes.
- **Aircraft:** light aircraft (about 140 kn flat out), twin-jet airliners and
  tri-jet wide-bodies (both about 440 kn; they need about 1 and 1.4 km of
  runway to lift off). On the ground, S with the throttle closed brakes.
  Llanbedr's apron has one of each airliner as well as the light aircraft; a
  crash leaves a burnt-out wreck.
- **Cars:** hatchbacks (small, about 84 mph flat out) and SUVs (bigger, about
  98 mph); a car you take is the kind it was.
- **The console:** ` (or /) opens it; `help` lists the commands and cheats
  (`tp`, `spawn`, `give`, `money`, `wanted`, `time`, `weather`, `disaster`, …).
- **Aiming down the sights:** hold right mouse (or LT) with a gun.
- **Trains and buses:** J shows the nearest station's (or bus stop's)
  timetable. Nearly every train runs late and most are replaced by a coach.
- **The map:** M opens it (and pauses the game). Drag it with the mouse, or
  move it with WASD, the arrows or the left stick, to look anywhere from
  Llanbedr to Porthmadog; scroll or + / - to zoom. "Back to you" (or Space,
  C, or A on a controller) brings it back to where you are. Double-click anywhere on
  it to go there (in the car, if you're driving; to the nearest road if you
  pick the sea); on a controller, move the crosshair there and press X.
- **Talking:** C, to anyone near, outdoors or in (residents, shop workers,
  pub regulars); 1 to 4 to reply.

Once in a while (one chance in a hundred each game hour) a storm surge,
an earthquake or a gale hits the coast.

Escape (or a controller's Menu button) pauses the game and opens a menu laid
out like Minecraft's: Back to Game, Options (controller settings, and Video
Settings for graphics), God Mode, Controls, and About & Credits, each page in
two columns of buttons and sliders ending in Done; Escape or B goes back a
page. It holds
settings (controller on or off, look sensitivity, invert look, stick
deadzone, all kept between visits), every control for keyboard and
controller, and About. Controllers work wired or over Bluetooth: anything
the browser sees in the standard layout (Xbox, PlayStation, Switch Pro),
paired with the computer first. Left stick moves and steers, right stick
looks, RT shoots and accelerates, LT brakes; the buttons stand in for the
keys, and the help in the corner switches to the controller's buttons.

Traffic drives the roads on the left, at about the limit for each road,
keeping its distance, stopping for people and for you, and turning at
random at junctions. It follows the time of day: busiest in the morning
and evening rush, steady through the day, thin in the small hours. Cars
come and go out of your sight, are solid, and have their lights on after
dark; they show as grey dots on the map.

About half the houses have something outside the front door: mostly what
you'd expect (a wheelie bin, recycling boxes, plant pots, a bike, a bench,
wellies, gas bottles), sometimes odd (a traffic cone, a shopping trolley,
an old armchair, a kayak, a stack of tyres, a gnome), and now and then
bizarre (a bathtub of geraniums, plastic flamingos, a red dragon, a red
phone box, a suit of armour, a toilet planter, a mannequin in a raincoat).

Under the mini-map are where you are, the date, the time and the weather.
Where you are comes from OpenStreetMap: a named area you're in (Castell
Harlech, Traeth Harlech, an estate, the golf course, Morfa Harlech), else
the nearest town, village or hamlet, else open country; Harlech itself
splits into its Upper and Lower Town. A new game starts on today's date and
the date turns over at midnight. At night the stars come out where the sky
is clear, and the moon rises with its real phase for the date, about fifty
minutes later each night; how much light it gives depends on how full it is.

Time passes at a minute every two seconds, so a day lasts 48 minutes; the
clock and the weather are shown under the mini-map. The sun rises about six
and sets about six. The weather turns between clear, cloudy, rain and fog.
Street lamps, lit windows and car headlights come on after dark or when the
weather closes in.

Weapons come in five slots: melee, pistols, shotguns, submachine guns and
rifles. You start with fists and a pistol; the rest lie about the streets,
marked on the map with a red star, and you pick them up by walking over
them. The melee slot runs from the real (cricket bat, crowbar, golf club,
claw hammer, machete) to the ridiculous (a frozen leek, a giant love spoon,
an inflatable daffodil, a wet fish, a slab of Blaenau slate). Hold Q for the
weapon wheel: time slows, move the mouse to a slot, scroll to change the
weapon in it, let go to take it up. 1 to 5 choose a slot directly. Whatever
you carry is in your hand, and guns are raised to aim.

Money lies about the streets too, £1 to £100 a time, mostly small change;
and about a third of the buildings you can go into have a packet or two
lying on the floor inside, which you can spot through the windows.

N shows or hides the corner map; M opens a large map with a key to every
symbol (scroll, + and -, or the D-pad zoom it from a street, where every
building is drawn, out to the whole coast with its towns and villages named): drug packets by colour, cash, dealers, police (a pig in a blue hat),
pubs (a pint), weapons, aircraft and your car.

Buildings have a storey for every row of windows, and the floors inside line
up with the windows outside; houses of more than one storey have stairs
along a side wall up to each floor.

There are pubs and bars wherever OpenStreetMap has one in Harlech, under
made-up names and with a sign over the door: Yr Hebog at the crossroads,
Tafarn y Graig down the hill, Y Llong Lwyd and Bar y Seren. Go to the bar
and press C to order from ten drinks; drink makes the world sway and wears
off at a unit an hour. On 44% of visits the barman drops a glass, and the
whole pub cheers.

Most buildings have a front door on the wall facing the nearest road. Press E
at it to go in: a room the shape of the building, with a floor, walls, a
ceiling light and furniture to suit it (a counter and shelves in a shop, a
bar in a pub, pews in a chapel, a table and sofa in a house). E at the door
again to come out. Ground floors only for now.

People walk the streets and paths, 600 of them, drawn at 0.6 of life size. On foot you cannot walk
through them; hit one with the car and they are knocked down.

On foot, click to use your weapon: 1 is fists, 2 a pistol. The camera sits
over your right shoulder and shots go through the crosshair. People who see
or hear trouble run, and about one in four comes at you with their fists.
Witnessed crimes raise your wanted level (Heddlu, up to five); the police
turn out in proportion, coming to grab you at one and shooting from two.
Stay out of their sight for 20 seconds to drop a level. Your health (Iechyd)
recovers when you are left alone; at none you come round on a street nearby
with the slate wiped clean. Knocked-out people are back on their feet elsewhere
after 25 seconds.

Buildings and the castle walls are solid on foot and in the car: the car
stops against a wall it hits square on and slides along one it grazes. Where
a mapped path runs through the castle walls you can walk through, which is
how you reach the inner ward. Trees, bushes and water are not solid.

Only what is near and in view is drawn: terrain gets coarser with distance,
and roads, buildings and plants are drawn in tile-sized pieces within a set
range. The readout in the top-left shows the frame rate and how many
triangles are being drawn.

To start somewhere else, add a grid reference to the address, for example
`?e=258480&n=331046&h=140&heading=90&pitch=-30` (easting, northing, height in
metres, compass heading and pitch in degrees).

## Tests

```sh
docker compose run --rm pipeline pytest pipeline/tests -q
npm test
```

## Measurements

Production build, Chrome, Apple M1 Pro, 1920 × 1080 render resolution
(2026-12-12): 60 fps over the castle, over the beach and from 1 km up.
First load transfers about 15 MB.

## Data and attribution

Sources, licences and checksums are in `pipeline/sources.toml` and
`docs/data-sources.md`.

- Contains public sector information licensed under the Open Government
  Licence v3.0 (Welsh Government 1 m LiDAR, DataMapWales).
- Contains OS data © Crown copyright and database right 2026.
- Map data © OpenStreetMap contributors
  (<https://www.openstreetmap.org/copyright>), available under the Open
  Database Licence (<https://opendatacommons.org/licenses/odbl/1-0/>). `pipeline/data/osm-harlech.json` and the generated `roads.json` and
  `buildings.json`, `water.json` and `vegetation/*.bin` are OpenStreetMap
  data under ODbL.

## Licence

Code: MIT, see `LICENSE`. The data keeps its own licences, above; the MIT
licence does not cover `pipeline/data/`.
