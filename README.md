# Order Up!

A 3D restaurant sim that runs in the browser. You start alone: seat guests, take orders, cook every dish, run plates, collect the bill and wash up. Profits buy new recipes, kitchen gear, tables and decor, then staff (host, waiters, dishwasher, line cooks), then automation (table tablets, smart timers, auto-chopper, dish machine, Robo-Runner, Robo-Chef). The goal is the Golden Spoon: a 4.7-star reputation and a $2,000 day.

Weeks run Monday to Sunday (weekends are busier), and every day has a lunch rush and a dinner rush. Guests get impatient, food burns, plates run out, and reviews move your reputation, which brings in more guests. A food critic shows up once you're good.

Your chef can wear any Minecraft skin: type a Java username (works when hosted on a normal website such as GitHub Pages) or upload a 64x64 / 64x32 skin PNG. Classic and slim arms are both supported.

Things you won't find in other cooking games:

- **Footprint heatmap.** The game records every step you take during service. Next morning your trail glows on the floor, and you can **rearrange the kitchen** (swap stations within a counter row) to cut the long trips. Staff path around the new layout automatically.
- **Your friends as regulars.** Invite Minecraft usernames in the shop (👥 Regulars). They drop by wearing their real skins with a nameplate, settle on a "usual" order, wait longer for you, tip extra, and sign their reviews.
- **Weather and The Daily Dish.** Every morning's newspaper reports yesterday's headline and today's forecast. Rain sells soup and pasta, heatwaves sell salads and sodas, cold snaps sell hearty food, and street festivals bring crowds who want burgers and pizza. Rain, snow, bunting and confetti show up in the street.
- **Recipe Lab.** Invent your own dishes from anything your kitchen can make (a fish burger, cheesy fries, a double patty...), name them, pick an icon and set the price. The chef's taste test rates the combination; good pairings sell and get glowing reviews that mention your dish by name, clashes and greedy prices don't. Your cooks learn new recipes automatically.
- **Health inspector.** From day 3 an inspector may turn up unannounced and walk your kitchen with a clipboard. Burnt food, piles of dirty plates, raw meat left out and messy tables all get written down. The grade (A, B or C) is posted by the front door, moves your reputation, and makes the next morning's paper.
- **Watch the replay.** Every service is recorded. From the end-of-day summary you can watch a time-lapse of the whole day (4x, 10x or 25x) with the clock and the till ticking along: see where the queue built up and who was stuck where.
- **Staff who grow.** Every hire has a personality (Speedy, Nimble hands, Cheerful, Quick learner, Night owl, Early bird) and earns experience from the work they actually do. Levels make them faster but they ask for a raise; the hardest worker is named Employee of the Day.
- **Daily Challenge.** Every day (UTC) the whole world gets the same shift: same restaurant setup, same weather, the same guests walking in at the same moments whatever you do. Play it as often as you like, then copy your score and dare your friends to beat it. Open `?daily` to jump straight in.
- **Guest stories.** A few guests come back over several visits with stories of their own: a first date that could end in a proposal (if you seat them at *their* table), a grump you can win over, a food blogger who can make you go viral, and a birthday kid who grows up to work for you. The paper reports the endings; the pause menu tracks the chapters.
- **Kitchen fires.** Leave burnt food on the heat and it catches fire, spreads to the next station and scares the dining room. Grab the extinguisher off the back wall (cooks will too). Smart Timers stop food from burning in the first place.
- **Postcards.** Save a framed snapshot of your restaurant, with the day's stats, from the end-of-day summary.

## Play

Any static web server works, for example:

```
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from disk doesn't work, because browsers block ES modules on `file://`.

Controls: **WASD**/arrows to move, **E**/**Space** to use, **R** for recipes, **F** to fast-forward once you have staff, **Esc** for the menu. You can also click or tap anything to walk there and use it. Phones get a joystick and a USE button.

## Code

| File | What it does |
|---|---|
| `js/data.js` | All content: ingredients, recipes, dishes, layout, shop, staff, goals |
| `js/sim.js` | The whole simulation: stations, plates, guests, staff AI, economy (no rendering) |
| `js/path.js` | Grid A* |
| `js/world.js` | three.js renderer and the in-world speech bubbles |
| `js/skin.js` | Minecraft-skin characters, procedural skins, username lookup |
| `js/ui.js`, `js/main.js` | HUD, shop, summary, input, saving |
| `js/audio.js` | Synthesised sound effects and music |
| `js/tests.js` | In-browser tests: open `index.html?test=1` |
| `assets/build_assets.py` | Blender script that builds every model in `assets/models/` |

The game saves to `localStorage` at the end of each day.
