# Footsteps of Spring

A meditative native-plant restoration game set on a 1.5 m plot of sunny clay grassland in San Francisco.

Open `index.html` in a browser; no build step.

- **Press and hold** a plant to pull it. Hold time and vibration strength scale with the plant's size, and dry summer clay grips harder than wet winter soil.
- **Tap** (or hover with a mouse) to identify a plant.

## Species

| | Species | Life cycle in the game |
|---|---|---|
| invasive | Bermuda buttercup (*Oxalis pes-caprae*) | Summer-dormant bulbs emerge with the first rains, bloom Dec–Apr, form bulbils from mid-winter (no seed in CA). Pulling usually leaves the bulb behind, weakened. |
| invasive | Cat's ear (*Hypochaeris radicata*) | Perennial flat rosette and taproot; flowers Apr–Sep; wind-blown seed, including from outside the plot. Taproot snaps more often in dry soil. |
| invasive | Ribwort plantain (*Plantago lanceolata*) | Perennial rosette; flowers Apr–Aug; seed drops nearby and persists in the soil. |
| native | California goldfields (*Lasthenia californica*) | Winter annual; blooms Feb–Apr, sets seed, dries by June. Needs open, sunny ground. |
| native | Footsteps of spring (*Sanicula arctopoides*) | Long-lived perennial; winter rosette, late-winter bloom, summer-dormant taproot. Slow to establish. |
| native | Sky lupine (*Lupinus nanus*) | Winter annual; blooms Mar–May; pods fling seed up to ~1 m; hard seed persists for years. |

## Model

- `sim.js`: individual-based simulation, no DOM, runs in Node too. Daily weather from SF monthly rain/fog odds drives soil moisture. Plants compete through **shade** (taller overlapping neighbours) and **crowding** (overlap weighted by relative size and root vigour). Seeds and bulbils go into a gridded soil bank and germinate with the rains, only where light reaches the ground.
- `render.js`: procedural top-down drawings of each species, the clay (which cracks as it dries), and pull marks.
- `main.js`: game loop, press-and-hold pulling with `navigator.vibrate` pulse trains, weather effects, optional synthesized sound, and saving to localStorage.
