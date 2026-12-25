# How to play

Everything the game does, by subject. The keys and buttons are in [controls.md](controls.md).

## The world

Three maps, all from real ground, roads and buildings:

- **Gogledd Cymru:** the six counties of North Wales. Harlech and the Ardudwy coast are where a new game starts and
  where most of the hand work is; round them are Eryri, Llŷn, Ynys Môn and Caergybi, the north coast by Conwy and
  Llandudno, Dyffryn Clwyd, Wrecsam and the Dee.
- **Y Gororau (the Marches):** Powys round Newtown and Welshpool, Shropshire to Shrewsbury and Oswestry, Chester and
  the Wirral.
- **Leicestershire:** Leicester, Loughborough, Hinckley, Melton Mowbray, Market Harborough and the country between.

**They are one map,** in the browser and the native game. Leicestershire stands just east of Shrewsbury, not at its true
distance, and the A5 runs across a short stretch of ordinary country between them. You can drive, walk or fly from
Harlech to Leicester without a break (see [Going to Leicestershire](#going-to-leicestershire)). Trains run on the
Cambrian coast line; the other railways have their tracks, stations and platforms, but no trains yet.

Harlech, its castle, the reservoir and the Ardudwy towns have content of their own: named pubs, Dewi, dialogue, the
castle's real plan, Llanbedr's traffic. Elsewhere it's what the map gives: streets, buildings, people, traffic, and
places without stories yet.

The ground is the real one, from 1 m LiDAR. Roads, the railway, buildings, walls, fences, hedges, woods and water come
from OpenStreetMap. The hills beyond come from OS Terrain 50.

- **Streamed as you go.** Detailed ground is fetched near you and dropped far behind. Roads,
  buildings and plants are built in tile-sized pieces as you approach. Terrain gets coarser with
  distance.
- **Sheep.** Flocks graze the farmland and meadows: each sheep grazes a while, head down, then
  ambles a few metres and grazes again, keeping to its flock and its field. (Not on the Switch yet.)
- **Where you are.** It shows under the corner map: a named area you're in (Castell Harlech, Traeth
  Harlech, an estate, the golf course), else the nearest town, village or hamlet. Harlech itself
  splits into its Upper and Lower Town.
- **What's solid.** Buildings, the castle walls, walls, fences, hedges, tree trunks, lampposts and
  shelters are solid on foot and in a car. You stop against them and slide along them. What you see
  is what's solid: a building or the castle is a block from the ground (or an arch) to its top. Below
  that top you're stopped, from a step under it you stand on it, and under an arch you walk through.
  Come down onto a wall or a roof (out of the free camera) and you can walk along it, and off its end.
  A small closed ring of wall (a plinth, a bin store) is one solid block.
- **Ways through.** Walls and fences always have a gap where a road or path crosses them. Every
  field and yard has at least one gateway.
- **Harlech castle.** Built to its real plan: G.T. Clark's measured description (1884), the old plans,
  and photographs (sources in `docs/castle-reference.md`). Its corner towers are drums 10.4 m
  across, with battered feet, string courses and battlements; the gatehouse's towers and stair
  turrets are round too, and the curtains are battlemented along their outer edges. (That's only
  how they're drawn: what you walk on and bump into is still the survey's.) Its gate passage runs through the gatehouse
  under an arch, from the inner ward to the bridge over the ditch. There's the hall's screens passage
  out to the west, and a postern in the north curtain. A stair climbs the gate porch to the gatehouse's
  first-floor door. Another climbs the inner faces of the east and south curtains, turning at a
  landing, to the wall-walk behind the parapet.
- **Slopes.** On foot you can climb a steep street but not a cliff (anything over about 48°). Kerbs
  and stairs are no trouble.
- **Terraces.** A row of houses mapped as one long building is split into its houses, each with its own
  door, colours, roof and chimneys. That's a row mapped as homes, or one mapped only as a building that
  stands two storeys high in a street: six houses' worth or more round it, a long row counting as the houses it
  holds, so an estate mapped as a few long rows (Penyrhwylfa's) is split too. Out in the fields a long building
  is a barn.
- **What buildings are made of.** Brick, stone, render, pebbledash, slate and tile, from real scans, chosen by where
  the building is and how old it looks: slate and stone in Harlech, red-brick terraces in Leicester. Windows are set
  into the walls. On the plainest graphics setting they're flat colours.
- **Streets.** Kerbs and pavements where it's built up, white lines on the bigger roads, and double yellow lines in the
  middle of towns.
- **Going in.** Most buildings have a front door facing the nearest road: E goes in. Inside is a room the
  shape of the building, fitted out for what it is: a counter and aisles in a shop, a bar in a pub, pews
  in a chapel, a reception and couches in a surgery, tables in a school, a table and sofa in a house. Taller houses
  have stairs to each floor. You can see into buildings through their windows; the glass is clear up close and darkens
  with distance.
- **Front doors.** About half the houses have something outside. Mostly it's what you'd expect (a
  wheelie bin, plant pots, a bike), sometimes odd (a shopping trolley, a gnome), and now and then
  bizarre (a bathtub of geraniums, a red dragon, a suit of armour).

## Time, weather and light

- **The clock.** Time passes at a minute every two seconds, so a day lasts 48 minutes. A new game
  starts on today's date.
- **Weather.** It turns between clear, cloudy, rain and fog. Let go of God Mode's fixed weather and
  it turns again within a few minutes.
- **Haze and fog.** Light dies away with distance as it does in real air: you can see about 30 km on
  a clear day, 16 km when it's cloudy, 7 km in rain and 800 m in fog. The air thins with height, so
  on a clear day the far hills go blue-grey, and a fog lies in the valleys and over the bay with the
  hilltops standing out of it.
- **After dark.** Street lamps light the road, windows glow, cars run with their headlights on, and
  the castle is floodlit. Stars come out where the sky is clear, and the moon rises with its real
  phase for the date.
- **Natural disasters.** Once in a while (a chance in a hundred each game hour) a storm surge, an
  earthquake or a gale hits the coast, one at a time (starting another from God Mode or the console
  waits for the first to end). A gale brings the rain in over a minute or so.

## You

Pause menu → Character changes who you are at any time: a man or a woman, five builds (Regular, Slim, Athletic, Broad,
Full), skin, face, eyes, hair, and what you wear from hat to shoes, in any colour.

- **Your body is one piece.** Neck, shoulders, elbows, hips and knees bend as one surface, and every garment is cut
  from the body that's wearing it, so clothes fit all five builds and move with you.
- **Skirts and dresses** hang from the hips and follow your stride.
- **Weather.** Outerwear left on Automatic puts a coat on when it rains.
- People in the street still have the older, simpler figure.

## Getting about

### Cars

A new game starts on foot by the health centre in Harlech, your car parked nearby (always on dry ground, never
in the reservoir); a saved game carries on
where you were, on your feet if you'd been flying. V brings the car to you on the nearest road.
Cars are hatchbacks (small, about 84 mph flat out) or SUVs (bigger and stronger, about 98 mph), and the garage has a
touring racer and a GT racer, faster again.

- **How it drives.** The car follows the terrain and feels the slope. Tyres have a grip limit: past
  it the front runs wide, the handbrake lets the back step out, and grass and mud slide where tarmac
  holds.
- **In the air.** Cars leave the ground over a crest taken fast or off a wall, and a hard landing
  hurts.
- **Where it can't go.** Off the road it's slower and gives up on hills. You can't drive into the
  sea, the lakes or the reservoir. A car caught in a storm surge can drive out of the water, never
  deeper in.
- **Damage.** Cars take damage from what they hit. Past half-wrecked they lose power and smoke; when
  wrecked they catch fire and go up about six seconds later (not while paused), leaving a burnt-out
  shell.
- **A new car.** V offers the garage's terms for a wreck: £30 to repair it and bring it to you, or
  £10 to collect it yourself from the beach car park.
- **Garage and boot.** Stopped in your car or standing beside it, the pause menu's Garage & boot changes which vehicle
  it is and keeps things in its boot. Each kind has a boot of its own.
- **Jumping out.** E gets you out at any speed: moving, you're thrown clear and tumble, and the car rolls on.
- **Taking one.** E next to a car in the traffic hauls the driver out and takes it, which is a crime
  if anyone sees. You get the kind of car it was.

### Bicycles

Bicycles stand about the towns (blue on the map). E gets on and off; it goes where you leave it. You pedal:
the cranks turn with the distance you ride, your feet on the pedals.

### Motorbikes

Motorbikes stand on their side stands about the towns, fewer than the bicycles, and show on the map as
bikes do. E gets on and off. A motorbike pulls a little harder than a car, tops out at about 105 mph, and leans
into the turns, more the faster and tighter you go.

### Nitrous

Hold Shift (L3 on a controller) in a car, on a bike or motorbike, or in an aircraft for a burst of power. The
tank lasts six seconds, fills again in fifteen, and run dry it waits for a fifth of a tank before it burns again.
The vehicle line under the place name, and a NITROUS bar over the speed (blue, orange while it burns), show
how much is left. While it burns, flames roar from the exhausts and the view widens with the speed.

### Water

The sea, the lakes, the reservoir and the rivers are water. No car or bike drives into them; an aircraft that
lands on water, or rolls onto it, ditches. On foot you wade the shallows on the bottom and swim out of your
depth: slowly, your head and shoulders out, no jumping, and a fall into water doesn't hurt. Swim to a low bank and
you climb out.

### Boats

Boats lie at their moorings: a rowing boat on the reservoir, a motor launch, a yacht and a jet ski in
Porthmadog harbour, and two dinghies and a jet ski on Harlech beach. Stand on the bank or in the
shallows beside one and E (Y on a controller) gets you in; E again gets you out onto the bank if it's
in reach, or over the side to swim if it isn't. W and S (RT and LT) are the oars or the throttle, A and
D (the left stick) steer, and a boat runs aground at the shore. They ride the waves, the yacht's sail
trims to the wind, and the yacht can't sail within about 40° of it (the wind is from the south-west).

| Boat | Where | Top speed |
|---|---|---|
| Rowing boat | the reservoir | about 2 m/s |
| Dinghy | Harlech beach | about 4 m/s |
| Motor launch | Porthmadog harbour | about 9 m/s |
| Yacht | Porthmadog harbour | about 4.5 m/s, sailing across the wind |
| Jet ski | Porthmadog harbour, Harlech beach | about 14 m/s |

### Trains and coaches

The Cambrian Coast line runs through, with real stations, platforms, shelters and signs. The
platforms are as wide as OpenStreetMap maps them, stand 0.9 m high and clear of the train's side,
and you walk up the slope at either end to stand on them.

- **Departures.** Departure boards and J show the next departures. After midnight they still show the
  evening's late trains.
- **Trains.** One from each end of the line every hour, 06:00 to 22:00. Most run to time: about a
  quarter run a few minutes late, and one in twenty is a replacement coach instead, by road.
- **Buses.** A red bus runs the coast road every hour each way, 07:00 to 21:00, calling at every stop.
  A stop is a yellow BWS / BUS sign with its name, and BUS STOP painted on the road. At a stop, E (Y on
  a controller) gets you on a standing bus or coach (£20, or free if you're broke) to the next stop,
  where you get off by the kerb. J at a stop shows its times.
- **Riding.** At a station, E (Y on a controller) boards a standing train from anywhere along either
  carriage (£20, or free if you're broke), and you get off at the next stop. Don't stand on the line.
- **Skipping the ride.** On a train or a bus, G (X on a controller) pays £100 to be at the next stop
  now. The train or bus goes on without you.

### Aircraft

Llanbedr airfield, from its real map: runways, taxiways, aprons and hangars. Nobody walks or drives
on the airside except the staff, a fire engine and an ambulance. The other maps' airfields have their runways, taxiways
and hangars too.

| Aircraft | Size | Top speed | Takes off at | Runway needed |
|---|---|---|---|---|
| Light aircraft | 8 m, high wing | about 140 knots | about 55 knots | very little |
| Twin-jet airliner | 33 m, 34 m span | about 440 knots | about 150 knots | about 1 km |
| Tri-jet wide-body | 55 m, 50 m span | about 440 knots | about 165 knots | about 0.9 km (in about 22 seconds) |

Those top speeds are with God Mode off. Its vehicle power goes for aircraft too, and a Creative game starts with it at six
times, which takes the light aircraft past 300 knots.

There's also a **fighter jet**, the quickest thing to turn or roll, which lifts off at about 145 knots; and a **jump
jet**. T (RB) switches it between hover mode, where it rises, hangs and lands straight up and down, and jet mode, where
it flies like the others and lifts off a runway at about 115 knots.

G (X) raises and lowers the landing gear on the jets. Gear up there's less drag; land without it and you're down on the
belly.

- **Parked planes.** The apron has an airliner, a wide-body, a fighter, a jump jet and light aircraft, as room allows,
  and more stand outside the hangars. Take one and another is wheeled out shortly.
- **The tug.** Stopped on the ground at the airfield, V (R3) calls the tug. It tows you out to the
  end of the runway and lines you up for take-off. It takes the straight way there, across the
  grass and past whatever's parked.
- **Air traffic.** Flights come and go all the time, mostly light aircraft with the odd airliner.
  One in a hundred dives on wherever you are.
- **Stalling.** Pull up too steeply or fly too slowly and the wings let go: the nose drops and you fall until you've
  speed again. More engine doesn't hold you up. The height is yours to lose.
- **Landing and crashing.** Land gently with the wings level. Flying into a building or the castle
  below its top is a crash; skimming low over fences, walls, hedges and trees isn't. A crash leaves
  a burnt, broken wreck where it came down.
- **Bailing out.** E gets you out, in the air or rolling along the ground. From more than about 25 m up you've a
  parachute on: you fall free until Space (A) opens it, and it opens itself in the end, 130 m up. E again cuts it away,
  and you fall. The aircraft flies on, nose dropping, until it comes down, and goes up in a fireball.
- **Falling.** Coming down harder than about 11 m/s (a 6 m drop) hurts, and from about 30 m it
  kills. Leaving the free camera puts you exactly where it was, even in mid-air; the first time, out
  of the view the game starts on, you're put on the ground below it.

### The jetpack

B puts it on or takes it off (or God Mode, or `spawn jetpack` in the console). Hold Space to rise and steer with
W A S D; let go and you come down. It never runs out, and wearing it, Space catches you out of any fall.

### Going to Leicestershire

- Drive or fly east. It's on the same map, past Shrewsbury on the A5.
- Or go straight there: `tp leics` and `tp harlech` in the console, or a double-click on the big map. Somewhere far off,
  its map loads first, which takes a few seconds.
- Your money, health, weapons and clothes are the same everywhere. A game saved in Leicestershire when it was a map of
  its own opens at the same spot on this one.
- (Before 2026-12-25 the browser had separate maps, with a flight over the clouds between them. The Switch still does.)

### The map

M opens a large map with a key to every symbol: drugs, cash, dealers, police, pubs, weapons,
aircraft, bicycles, bus stops, trains, your car, the traffic and Dewi (a big brown footprint). Both maps show the roads, buildings,
water and railway, and Llanbedr airfield's runways, taxiways, aprons and hangars. Islands in the
lakes are drawn as land.

- **Moving it.** Drag it anywhere, and zoom from a single street out to the whole map.
- **Finding a place.** `/` searches for a town, village or street by name, with or without its accents.
- **Waypoints.** Right-click a spot (Y on a controller, for the middle of the map) to mark it: both maps draw the way
  there by road and the HUD counts down the distance. Right-click it again to clear it; it clears itself when you
  arrive.
- **Travelling by map.** Double-click a spot to go straight there: in your car if you're driving,
  or to the nearest road if you pick the sea.

## People

1,400 people walk the streets and paths of all the towns, round the castle's walls and the buildings,
not through them. Traffic drives on the left, busiest in the morning and evening rush and thin in the
small hours.

- **Talking.** C talks to whoever's beside you, outdoors or in: locals, shop workers, pub regulars,
  dealers, the police. 1 to 4 choose your reply.
- **What they say.** Locals greet you, tell you what's worth seeing, might spare a pound, and may
  take offence. Pub regulars have stories and stand rounds.
- **They notice the state you're in.** Drunk or high, you talk differently: slurring after a few
  pints, telling everyone you love them on MDMA, insisting the castle is breathing on LSD.
- **Dewi.** A big hairy man, twice anyone else's size, runs about Harlech: round the castle for a
  few minutes, then down to the beach, and back. He's on both maps as a big brown footprint. Talk
  to him (C) and it's even odds: he gives you two bags of something, or he comes for you.
- **Pubs.** There's one wherever OpenStreetMap has one, under made-up names (Yr Hebog, Tafarn y
  Graig, Y Llong Lwyd, Bar y Seren). C at the bar orders from ten drinks; drink makes the world
  sway and wears off at a unit an hour. On 44% of visits the barman drops a glass and the whole pub
  cheers.

## Trouble

### Weapons

Weapons come in five slots: melee, pistols, shotguns, submachine guns and rifles.

- **What you start with.** Fists and a pistol. The rest lie about the streets, marked with a red
  star on the map; walk over one to pick it up.
- **Melee.** From the real (a cricket bat, a crowbar, a machete) to the ridiculous (a frozen leek, a
  giant love spoon, an inflatable daffodil, a wet fish, a slab of Blaenau slate).
- **Ammunition.** Guns carry a magazine and spare rounds, shown as "Pistol 9/36".
- **Aiming.** The camera sits over your right shoulder and shots go through the crosshair; hold the
  right button to aim down the sights.

### The police

Witnessed crimes raise your wanted level, up to five stars (Police, on the HUD). The police turn out in
proportion: at one star they come to grab you, from two they shoot. Stay out of sight for 20
seconds to drop a level. One shotgun blast is one crime, however many pellets hit.

Smashing into other people's cars, walls and buildings counts too. A knock or two is let go; about half a car's
worth of damage in a minute or so (one crash at 35 mph, three at 22) and someone calls them. A driver you've hit
always does. A wall's only reported if somebody's near enough to hear it.

### People in a fight

People who see trouble run, and about one in four comes at you. Knocked down, they go as ragdolls,
thrown the way the blow came, and are back on their feet elsewhere after a while. Anyone you knock
out drops some cash.

### Health

Your health recovers when you're left alone. At none, the game slows and drains to grey and a
word for the state you're in slams onto the screen (PLASTERED, WANKERED, SHITFACED, LEGLESS...),
with what did it beneath. You come round at the nearest hospital or health centre: Ysbyty Alltwen in
Tremadog, or the health centre on Ffordd Morfa in Harlech. The slate is wiped clean. While the screen
is up you can't move, use anything or open the pause menu; you're out of any car, train or room
where you went down, and the garage's offer is withdrawn. Coming round puts you well and not
wanted, even from a save made on that screen: close or reload the page on it and you come round at the
health centre all the same. A wrecked car you left is a burnt-out shell when you come back to it.

## Money

Survival starts you with £100. Cash lies about the streets (£1 to £100, mostly small change).

## Drugs and drink

Packets lie about the streets and on the floor in about one house in three, and about one person
in thirty is a dealer (dark hoodie, grey
joggers) working a street corner. E next to a dealer buys what they sell (£10 to £50), and with no
cash they give you one free every two minutes. T chooses what to take and G takes it.

- **The effects.** Each substance has stylised effects of its kind on speed, damage, healing, aim
  and the view, and many wear off into a come-down. Doubling up or mixing costs health, and too much at once is an
overdose: you're warned when you're close, and past it you go down (heroin gets you there soonest,
cannabis slowest).
- **Your hands and feet.** What you've taken (and drunk) gets into the controls too, as the real
  things do:
  - **Ketamine:** you trip over and go down for a moment, more often running; your walking and
    steering wander; your reactions are slow; left and right swap now and then.
  - **Heroin:** your reactions are slow, and you nod off, the screen dimming and the controls going
    for a second or three, whatever you're driving or flying.
  - **LSD and mushrooms:** left and right swap for a few seconds at a time, you wander, and now and
    then you trip.
  - **Speed, cocaine and MDMA:** the shakes, on your aim and the view.
  - **Cannabis:** a little slower to react.
  - **Drink:** past a couple of pints you wander and react slowly, and well gone you fall over.
  - **Come-downs:** shaky and slow.
  - Tripping takes a little health; you can't trip in mid-jump, falling, or on a train.
- **Taking them.** You can take what you carry on foot or driving (G; X on a controller), but not at the controls of
  an aircraft, where those are its gear and a jump jet's mode.
- **Sanity.** It runs down once you've gone two minutes without anything working. A dose lifts it,
  and the come-down lets it slip. Low sanity sways, greys and shakes the view, and at none you black out.
- **The law.** Taking anything where the police can see is a crime.

## The reservoir

The reservoir is private: nobody else (walkers, police, traffic) goes on its land. You hold the
key to its gate. E at the gate unlocks it, opens it, shuts it and locks it, in turn, and you can only
cross onto or off the land through the open gate (Y on the Switch). Walk off with the gate open or
unlocked and you're reminded once.

## God Mode and the console

God Mode, in the pause menu, bends the rules while it's switched on. It's kept between visits. Its
quick actions come first, at the top: the spawns, every weapon, five of everything, full health,
£1,000, sobering up, mending the car and starting a disaster.
- **Rules you can switch off.** Infinite health, sanity, money, ammo or nitrous, rapid fire, indestructible vehicles (cars, bikes
  and aircraft: they bump down, stop at a wall and float, and never wreck), and the
  wanted level held at any number of stars. Infinite health is on to start with, and `god on` in the
  console turns it on: then nothing hurts you at all, not a fall, a train or a burning car.
- **What you can tune.** The speed of time, walking speed, the free camera's speed, vehicle power, traffic, fixed
  weather and the time of day.
- **What it can hand you.** Every weapon, five of every substance (or five of one you choose), full
  health, £1,000, a repaired car, and teleporting to any town, station or pub.
- **Spawning.** A car, a bicycle, any of the five aircraft, or the jetpack.

The command console (`` ` ``) does much of the same from the keyboard. See
[controls.md](controls.md#the-command-console).

## Graphics

The pause menu's Video Settings have five presets: ultra low, low, medium, high and ultra.

- **ERYRI.** An experimental second renderer with finer ground, trees and grass, slower than the Classic one
  ([eryri.md](eryri.md)).
- **Every setting on its own.** Render resolution, render distance, shadows, anti-aliasing, the
  night glow, sky lighting, how many buildings show their rooms, surfaces (plain, made-up detail or
  photographed) and tree detail.
- **Presets.** Change any setting and the preset becomes custom; all settings are kept.
- **Starting preset.** A console (Edge on Xbox) or a phone starts on ultra low, and a tablet on low;
  otherwise 2 GB of memory or less starts on ultra low and 4 GB on low.
- **Out of memory.** If the graphics run out of memory, the game drops to the next lighter preset by
  itself.

## Sound

You hear the place: the wind, louder in a storm and on the tops, the rain, and the sea as you near the shore; birds by
day, owls by night, gulls on the coast and sheep in the fields (on the web, where they're drawn). Your footsteps change
with the ground. Cars rev and change gear, tyres hiss, skid and crunch on the rough, and traffic, trains, buses and
aircraft get louder as they come near and drop in pitch as they pass. Guns, blows, crashes and explosions come from where
they happen, late if they're far away, and everything's muffled from indoors. H sounds your horn.

Options has the volume, a separate one for the weather and wildlife, and whether you still hear the game with another
window in front (off to begin with). In a browser there's no sound until you first press a key, click or tap.

## Language

Options → Language · Iaith switches the interface between English and Welsh (Cymraeg): the menus,
the HUD, the map and its key, the hints, the clock panel and the going-down screen. The game reloads
to redraw everything, and the choice is kept. People's dialogue and passing messages are in English
for now.

## Creative, Survival and saving

New Game offers two ways to play:

- **Creative:** starts in Gogledd Cymru or Leicestershire with God Mode on: infinite health, money and ammunition,
  fast, indestructible vehicles and endless nitrous.
- **Survival:** starts in Leicestershire with God Mode off and £100.

The game saves itself every couple of seconds, so closing it puts you back where you were. Save Game keeps a copy that
the autosave won't touch, and Load Game goes back to one. A save covers every region. The browser keeps saves in its own
storage, the desktop app in your app folder, and the Switch on the SD card, all in the same format.

## Loading

While the world loads, the splash screen shows a bar and a line about what's going on round here
(nipping to the shop, filling up in Porthmadog because Harlech's fuel is daylight robbery, and the
like), in English or Welsh.
