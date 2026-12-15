// All game content in one place: ingredients, processes, dishes, shop catalogue, kitchen layout.
// Pure data (no three.js) so the simulation can run headless in tests.

export const SERVICE_SECONDS = 300;      // one day of service (real seconds), 11:00 -> 21:00
export const OPEN_HOUR = 11, CLOSE_HOUR = 21;
export const START_MONEY = 150;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WEEKDAY_DEMAND = [0.9, 0.9, 1.0, 1.0, 1.2, 1.3, 1.1];   // weekends are busier
export const START_PLATES = 6;

// Fridge ingredients and their cost per unit.
export const INGREDIENTS = {
  bun:       { name: 'Bun',          cost: 0.4,  icon: '🍞' },
  patty_raw: { name: 'Beef patty',   cost: 1.0,  icon: '🥩' },
  cheese:    { name: 'Cheese',       cost: 0.3,  icon: '🧀' },
  lettuce:   { name: 'Lettuce',      cost: 0.3,  icon: '🥬' },
  tomato:    { name: 'Tomato',       cost: 0.3,  icon: '🍅' },
  potato:    { name: 'Potato',       cost: 0.25, icon: '🥔' },
  pasta_raw: { name: 'Spaghetti',    cost: 0.5,  icon: '🍝' },
  steak_raw: { name: 'Steak',        cost: 3.5,  icon: '🥩' },
  fish_raw:  { name: 'Cod fillet',   cost: 2.0,  icon: '🐟' },
  dough:     { name: 'Pizza dough',  cost: 0.6,  icon: '🫓' },
};

// Every item that can exist, with its display name and 3D model key.
export const ITEMS = {
  bun: { name: 'Bun', model: 'bun' },
  patty_raw: { name: 'Raw patty', model: 'patty_raw' },
  patty_cooked: { name: 'Cooked patty', model: 'patty_cooked' },
  cheese: { name: 'Cheese', model: 'cheese' },
  lettuce: { name: 'Lettuce', model: 'lettuce' },
  lettuce_chopped: { name: 'Chopped lettuce', model: 'lettuce_chopped' },
  tomato: { name: 'Tomato', model: 'tomato' },
  tomato_chopped: { name: 'Sliced tomato', model: 'tomato_chopped' },
  potato: { name: 'Potato', model: 'potato' },
  fries_raw: { name: 'Cut potatoes', model: 'fries_raw' },
  fries: { name: 'Fries', model: 'fries' },
  pasta_raw: { name: 'Dry spaghetti', model: 'pasta_raw' },
  pasta_cooked: { name: 'Spaghetti', model: 'pasta_cooked' },
  steak_raw: { name: 'Raw steak', model: 'steak_raw' },
  steak_cooked: { name: 'Steak', model: 'steak_cooked' },
  fish_raw: { name: 'Raw cod', model: 'fish_raw' },
  fish_fried: { name: 'Fried cod', model: 'fish_fried' },
  dough: { name: 'Pizza dough', model: 'dough' },
  pizza: { name: 'Pizza', model: 'pizza' },
  soup: { name: 'Tomato soup', model: 'soup' },
  drink: { name: 'Soda', model: 'drink' },
  burnt: { name: 'Burnt mess', model: 'patty_burnt' },
  extinguisher: { name: 'Fire extinguisher', model: 'extinguisher' },
};

export const CHOP_TIME = 2.4;   // seconds of work per item
export const WASH_TIME = 1.8;   // seconds of work per plate
export const SODA_TIME = 2.5;

// Station processes. Cooking items burn if left `burn` seconds after they are done.
export const CHOP = { lettuce: 'lettuce_chopped', tomato: 'tomato_chopped', potato: 'fries_raw' };
export const COOK = {
  grill: { patty_raw: ['patty_cooked', 7], steak_raw: ['steak_cooked', 10] },
  fryer: { fries_raw: ['fries', 6], fish_raw: ['fish_fried', 8] },
  stove: { pasta_raw: ['pasta_cooked', 8], tomato_chopped: ['soup', 9] },
};
export const BURN_AFTER = 7;          // seconds past done before it burns (without Smart Timers)
export const PIZZA_PARTS = ['dough', 'tomato_chopped', 'cheese'];
export const PIZZA_TIME = 11;

// Dishes: a plate holding exactly `parts` (order doesn't matter) is that dish.
export const DISHES = {
  burger:       { name: 'Burger',         price: 8,  parts: ['bun', 'patty_cooked'], start: true },
  fries:        { name: 'Fries',          price: 4,  parts: ['fries'], start: true },
  drink:        { name: 'Soda',           price: 3,  parts: [], drink: true, start: true },
  cheeseburger: { name: 'Cheeseburger',   price: 10, parts: ['bun', 'patty_cooked', 'cheese'], cost: 60 },
  salad:        { name: 'Garden Salad',   price: 7,  parts: ['lettuce_chopped', 'tomato_chopped'], cost: 90 },
  combo:        { name: 'Burger & Fries', price: 13, parts: ['bun', 'patty_cooked', 'fries'], cost: 140 },
  deluxe:       { name: 'Deluxe Burger',  price: 16, parts: ['bun', 'patty_cooked', 'cheese', 'lettuce_chopped', 'tomato_chopped'], cost: 260 },
  pasta:        { name: 'Spaghetti Pomodoro', price: 13, parts: ['pasta_cooked', 'tomato_chopped'], cost: 220, needs: 'stove' },
  soup:         { name: 'Tomato Soup',    price: 9,  parts: ['soup'], cost: 160, needs: 'stove' },
  fishchips:    { name: 'Fish & Chips',   price: 17, parts: ['fish_fried', 'fries'], cost: 280 },
  steak:        { name: 'Steak Frites',   price: 24, parts: ['steak_cooked', 'fries'], cost: 380 },
  pizza:        { name: 'Margherita Pizza', price: 19, parts: ['pizza'], cost: 320, needs: 'oven' },
};
export const DISH_ORDER = ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo', 'deluxe', 'soup', 'pasta', 'fishchips', 'steak', 'pizza'];

// Which raw ingredient + process makes each component (used by cook AI and hints).
export const COMPONENT_SOURCE = {
  bun: { ing: 'bun' }, cheese: { ing: 'cheese' },
  patty_cooked: { ing: 'patty_raw', cook: 'grill' },
  steak_cooked: { ing: 'steak_raw', cook: 'grill' },
  lettuce_chopped: { ing: 'lettuce', chop: true },
  tomato_chopped: { ing: 'tomato', chop: true },
  fries: { ing: 'potato', chop: true, cook: 'fryer' },
  fish_fried: { ing: 'fish_raw', cook: 'fryer' },
  pasta_cooked: { ing: 'pasta_raw', cook: 'stove' },
  soup: { ing: 'tomato', chop: true, cook: 'stove' },
  pizza: { pizza: true },
};

// ------------------------------------------------------------------ kitchen & dining layout
// Grid cells are 1 m. x: 0..W-1 left->right, z: 0..D-1 back->front. Stations face +z (their access cell is z+1)
// unless `face` says otherwise. `own` = owned at start; others are bought in the shop (slot shown greyed).
export const W = 16, D = 13;
export const DOOR = { x: 14, z: 12 };          // door cell in the front wall (guests spawn outside)
export const WAIT_SPOT = { x: 13.5, z: 10.6 }; // queue starts here

export const STATIONS = [
  { id: 'fridge',  type: 'fridge',  x: 0,  z: 0, own: true },
  { id: 'counter1', type: 'counter', x: 1, z: 0, own: true },
  { id: 'board1',  type: 'board',   x: 2,  z: 0, own: true },
  { id: 'board2',  type: 'board',   x: 3,  z: 0, price: 150, label: '2nd Cutting Board' },
  { id: 'stove1',  type: 'stove',   x: 4,  z: 0, price: 380, label: 'Stove' },
  { id: 'grill1',  type: 'grill',   x: 5,  z: 0, own: true },
  { id: 'grill2',  type: 'grill',   x: 6,  z: 0, price: 300, label: '2nd Grill' },
  { id: 'fryer1',  type: 'fryer',   x: 7,  z: 0, own: true },
  { id: 'fryer2',  type: 'fryer',   x: 8,  z: 0, price: 260, label: '2nd Fryer' },
  { id: 'oven1',   type: 'oven',    x: 9,  z: 0, price: 650, label: 'Pizza Oven' },
  { id: 'counter2', type: 'counter', x: 10, z: 0, own: true },
  { id: 'sink',    type: 'sink',    x: 11, z: 0, own: true },
  { id: 'dishmachine', type: 'dishmachine', x: 12, z: 0, price: 800, label: 'Dish Machine', auto: true },
  { id: 'trash',   type: 'trash',   x: 13, z: 0, own: true },
  { id: 'extinguisher', type: 'extinguisher', x: 14, z: 0, own: true },
  { id: 'chopper', type: 'chopper', x: 0,  z: 2, face: 'east', price: 450, label: 'Auto-Chopper', auto: true },
  // the pass line (z=3): kitchen side reaches from z=2, dining side from z=4
  { id: 'rack',    type: 'rack',    x: 1,  z: 3, own: true, face: 'both' },
  { id: 'counter3', type: 'counter', x: 2, z: 3, own: true, face: 'both' },
  { id: 'counter4', type: 'counter', x: 3, z: 3, own: true, face: 'both' },
  { id: 'pass1',   type: 'pass',    x: 4,  z: 3, own: true, face: 'both' },
  { id: 'pass2',   type: 'pass',    x: 5,  z: 3, own: true, face: 'both' },
  { id: 'pass3',   type: 'pass',    x: 6,  z: 3, own: true, face: 'both' },
  { id: 'pass4',   type: 'pass',    x: 7,  z: 3, price: 120, label: 'Extra Pass Space', face: 'both' },
  { id: 'counter5', type: 'counter', x: 8, z: 3, own: true, face: 'both' },
  { id: 'soda',    type: 'soda',    x: 9,  z: 3, own: true, face: 'both' },
];
// cells left open in the pass line so people can walk between kitchen and dining room
export const PASS_GAPS = [{ x: 0, z: 3 }, { x: 10, z: 3 }, { x: 11, z: 3 }];

// Tables: x,z = top-left cell; seats = 2 (1x1 table, chairs east/west) or 4 (2x1 table, chairs N/S).
export const TABLES = [
  { id: 't1', seats: 2, x: 2,  z: 6,  own: true },
  { id: 't2', seats: 2, x: 5,  z: 6,  own: true },
  { id: 't3', seats: 4, x: 8,  z: 6,  own: true },
  { id: 't4', seats: 2, x: 2,  z: 9,  price: 220 },
  { id: 't5', seats: 4, x: 5,  z: 9,  price: 380 },
  { id: 't6', seats: 4, x: 8,  z: 9,  price: 420 },
  { id: 't7', seats: 2, x: 11, z: 6,  price: 300 },
  { id: 't8', seats: 4, x: 1,  z: 11, price: 520, face: 'wall' },
];

export const DECOR = [
  { id: 'plants', label: 'Potted Plants', price: 120, appeal: 0.06, desc: 'Greenery in the corners.' },
  { id: 'lamps', label: 'Pendant Lamps', price: 200, appeal: 0.08, desc: 'Warm light over every table.' },
  { id: 'menuboard', label: 'Chalk Menu Board', price: 150, appeal: 0.05, desc: 'Guests decide faster (browse time -30%).' },
  { id: 'shelves', label: 'Pantry Shelves', price: 160, appeal: 0.05, desc: 'Jars and colour on the walls.' },
  { id: 'jukebox', label: 'Music', price: 260, appeal: 0.08, desc: 'Background music: guests wait longer (+15% patience).' },
];

export const STAFF = {
  host:   { name: 'Host',        wage: 25, desc: 'Greets guests at the door and seats them.', color: '#c84b3a' },
  waiter: { name: 'Waiter',      wage: 35, desc: 'Takes orders, runs food from the pass, clears tables.', color: '#2c7a7b' },
  washer: { name: 'Dishwasher',  wage: 25, desc: 'Keeps clean plates on the rack.', color: '#6b7280' },
  cook:   { name: 'Line Cook',   wage: 50, desc: 'Cooks tickets from start to finish and puts plates on the pass.', color: '#e8e2d0' },
};
export const MAX_STAFF = { host: 1, waiter: 3, washer: 2, cook: 3 };

export const AUTOMATION = [
  { id: 'tablets', label: 'Table Tablets', price: 550, desc: 'Guests order on a tablet: tickets print in the kitchen by themselves.' },
  { id: 'timers', label: 'Smart Timers', price: 480, desc: 'Grills, fryers and the stove hold food at perfect. Nothing burns.' },
  { id: 'chopper', label: 'Auto-Chopper', price: 450, desc: 'Drop veg in, it chops itself (3 at a time).', station: 'chopper' },
  { id: 'dishmachine', label: 'Dish Machine', price: 800, desc: 'Load dirty plates, it washes the whole rack in 6 s.', station: 'dishmachine' },
  { id: 'supplier', label: 'Wholesale Supplier', price: 650, desc: 'Ingredients cost 35% less.' },
  { id: 'robo_runner', label: 'Robo-Runner', price: 1400, desc: 'A robot that carries finished plates to tables. No wage.' },
  { id: 'robo_chef', label: 'Robo-Chef', price: 2600, desc: 'A robot line cook. Slower than a person, never tired, no wage.' },
];

export const UPGRADES = [
  { id: 'plates', label: '+4 Plates', price: 60, repeat: 4, desc: 'More clean plates before someone has to wash up.' },
  { id: 'shoes', label: 'Non-slip Shoes', price: 180, desc: 'You move 20% faster.' },
  { id: 'knife', label: 'Chef\'s Knife', price: 140, desc: 'Chopping is 40% faster (everyone).' },
  { id: 'sponge', label: 'Steel Sponge', price: 120, desc: 'Washing is 40% faster (everyone).' },
  { id: 'training', label: 'Staff Training', price: 300, repeat: 3, desc: 'All staff work and walk 15% faster per level.' },
  { id: 'signage', label: 'Street Sign', price: 350, desc: 'More people notice you: +20% guests.' },
];

// Goals: shown one at a time, paid when done. The last one is the Golden Spoon (the ending).
export const GOALS = [
  { id: 'serve1', text: 'Serve your first guest', test: s => s.stats.served >= 1, reward: 20 },
  { id: 'serve10', text: 'Serve 10 guests', test: s => s.stats.served >= 10, reward: 40 },
  { id: 'recipe', text: 'Add a new dish to the menu', test: s => s.menu.length > 3, reward: 50 },
  { id: 'hire', text: 'Hire your first staff member', test: s => s.staffCount() >= 1, reward: 60 },
  { id: 'day300', text: 'Make $300 in one day', test: s => s.stats.bestDay >= 300, reward: 100 },
  { id: 'tables5', text: 'Have 5 tables', test: s => s.tables.filter(t => t.owned).length >= 5, reward: 120 },
  { id: 'rep4', text: 'Reach a 4-star reputation', test: s => s.rep >= 4, reward: 150 },
  { id: 'auto', text: 'Buy your first automation', test: s => AUTOMATION.some(a => s.owned.has(a.id)), reward: 150 },
  { id: 'menu8', text: 'Offer 8 dishes', test: s => s.menu.length >= 8, reward: 250 },
  { id: 'day1000', text: 'Make $1,000 in one day', test: s => s.stats.bestDay >= 1000, reward: 300 },
  { id: 'handsoff', text: 'Serve 25 guests in a day without cooking yourself', test: s => s.stats.handsOffBest >= 25, reward: 400 },
  { id: 'golden', text: 'Win the Golden Spoon: 4.7 stars and $2,000 in a day', test: s => s.rep >= 4.7 && s.stats.bestDay >= 2000, reward: 1000, final: true },
];

export const REVIEWS = {
  5: ['Best burger in town. Fight me.', 'Fast, hot, perfect. Coming back tomorrow.', 'The chef waved at us. 10/10.', 'I would marry these fries.'],
  4: ['Really good, a little wait.', 'Lovely spot, friendly staff.', 'Solid food, will return.'],
  3: ['Fine. The food was fine.', 'Took a while but it was okay.', 'Decent, nothing special.'],
  2: ['We waited forever.', 'Cold by the time it came.', 'The place needs more hands.'],
  1: ['Walked out hungry.', 'Nobody even took our order!', 'Never again.'],
};

export const REVIEWS_NO_TABLE = ['Couldn’t even get a table.', 'Packed! We’ll try another night.', 'The queue was out the door.'];

export const FIRST_NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fern', 'Gus', 'Hana', 'Ivo', 'June', 'Kai', 'Lou', 'Mina', 'Noor', 'Otis', 'Pia', 'Quin', 'Rosa', 'Sol', 'Theo', 'Uma', 'Vic', 'Wren', 'Yuki', 'Zed'];

// ------------------------------------------------------------------ weather & events
// demand multiplies guest arrivals; likes multiply how often a dish is ordered; drink = chance each guest adds a soda.
export const WEATHER = {
  sunny:    { name: 'Sunny', icon: '☀️', demand: 1.0, drink: 0.45, likes: {}, blurb: 'Clear skies. A normal day out there.' },
  rain:     { name: 'Rain', icon: '🌧️', demand: 0.85, drink: 0.3, likes: { soup: 3, pasta: 1.8, fishchips: 1.4, salad: 0.5 }, blurb: 'Rain all day: fewer people out, and the ones who come in want something warm. Soup and pasta will fly.' },
  heat:     { name: 'Heatwave', icon: '🥵', demand: 1.1, drink: 0.8, likes: { salad: 2.6, soup: 0.25, steak: 0.7 }, blurb: 'Scorcher! Everyone wants a cold soda and a salad. Nobody wants hot soup.' },
  cold:     { name: 'Cold snap', icon: '❄️', demand: 0.9, drink: 0.25, likes: { soup: 2.6, steak: 1.6, pasta: 1.5, salad: 0.4 }, blurb: 'Freezing out. Hearty food sells: soup, steak, pasta.' },
  festival: { name: 'Street festival', icon: '🎉', demand: 1.5, drink: 0.6, likes: { burger: 1.5, combo: 1.6, pizza: 1.6, fries: 1.4 }, blurb: 'The street festival is on! Expect crowds who want burgers, fries and pizza. Fast food wins today.' },
};
/** Deterministic weather for a given save + day (day 1 is always sunny; festivals from day 4). */
export function weatherFor(worldSeed, day) {
  if (day <= 1) return 'sunny';
  let h = (worldSeed ^ Math.imul(day, 2654435761)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
  const r = h / 4294967296;
  if (day >= 4 && r < 0.1) return 'festival';
  return r < 0.5 ? 'sunny' : r < 0.68 ? 'rain' : r < 0.84 ? 'heat' : 'cold';
}

// ------------------------------------------------------------------ friends (Minecraft usernames who drop by as regulars)
export const MAX_FRIENDS = 8;
export const FRIEND_VISIT_CHANCE = 0.4;
export const FRIEND_REVIEWS = {
  5: ['The usual, perfect as always.', 'Best spot in town, and I know the chef!', 'Came for the food, stayed for the vibes.'],
  4: ['Good stuff. Bit of a wait but worth it.', 'Solid as ever.'],
  3: ['It was fine. The chef looked stressed.', 'Okay today. Not your best.'],
  2: ['Waited ages for my food...', 'Are you okay in there?'],
  1: ['Left hungry. Rough day, chef?', 'Couldn’t even get served.'],
};

// station rows that can be rearranged in prep (stations only swap within their own row)
export const LAYOUT_ROWS = { back: 0, pass: 3 };

// ------------------------------------------------------------------ Recipe Lab (invent your own dishes)
export const LAB = { fee: 120, max: 4, maxParts: 5, nameMax: 22 };
export const LAB_ICONS = ['🍽️', '🥪', '🌯', '🌮', '🥙', '🍱', '🥘', '🍛', '🍜', '🧆', '🥞', '🥧', '🍤', '🌭', '🥗', '⭐'];
export const COMPONENT_ICON = { bun: '🍞', patty_cooked: '🍖', cheese: '🧀', lettuce_chopped: '🥬', tomato_chopped: '🍅', fries: '🍟',
  fish_fried: '🐟', pasta_cooked: '🍝', steak_cooked: '🥩', soup: '🥣' };
// what each component is worth on a plate, and how well pairs go together (-2 clash .. +2 classic)
const FLAVOR_VALUE = { bun: 2, patty_cooked: 5, cheese: 2, lettuce_chopped: 2, tomato_chopped: 2, fries: 4, fish_fried: 8, pasta_cooked: 7, steak_cooked: 14, soup: 7 };
const PAIRS = {
  'bun+patty_cooked': 2, 'bun+cheese': 1, 'bun+steak_cooked': 1.5, 'bun+fish_fried': 1.5, 'bun+lettuce_chopped': 0.5, 'bun+tomato_chopped': 0.5, 'bun+soup': 1,
  'bun+pasta_cooked': -2, 'bun+bun': -1,
  'cheese+patty_cooked': 2, 'lettuce_chopped+patty_cooked': 1, 'patty_cooked+tomato_chopped': 1, 'fries+patty_cooked': 1, 'patty_cooked+patty_cooked': 1,
  'patty_cooked+steak_cooked': -1, 'fish_fried+patty_cooked': -1.5, 'pasta_cooked+patty_cooked': 1, 'patty_cooked+soup': -1,
  'cheese+tomato_chopped': 1, 'cheese+lettuce_chopped': 0.5, 'cheese+fries': 1.5, 'cheese+pasta_cooked': 2, 'cheese+steak_cooked': 0.5, 'cheese+fish_fried': -2,
  'cheese+soup': 1, 'cheese+cheese': 0.5,
  'lettuce_chopped+tomato_chopped': 2, 'lettuce_chopped+steak_cooked': 1, 'fish_fried+lettuce_chopped': 1, 'fries+lettuce_chopped': -0.5,
  'lettuce_chopped+pasta_cooked': -1, 'lettuce_chopped+soup': -1.5, 'lettuce_chopped+lettuce_chopped': -0.5,
  'pasta_cooked+tomato_chopped': 2, 'steak_cooked+tomato_chopped': 0.5, 'fish_fried+tomato_chopped': 0.5, 'tomato_chopped+tomato_chopped': -0.5,
  'fish_fried+fries': 2, 'fries+steak_cooked': 2, 'fries+pasta_cooked': -2, 'fries+soup': -1,
  'fish_fried+steak_cooked': -1, 'fish_fried+soup': -0.5, 'pasta_cooked+steak_cooked': -0.5, 'pasta_cooked+soup': -1.5, 'soup+steak_cooked': -0.5,
  'steak_cooked+steak_cooked': -1, 'soup+soup': -1, 'fish_fried+fish_fried': -0.5, 'fries+fries': 0, 'pasta_cooked+pasta_cooked': -1,
};
const MAINS = new Set(['patty_cooked', 'steak_cooked', 'fish_fried', 'pasta_cooked', 'soup']);
const pairKey = (a, b) => [a, b].sort().join('+');
/** The chef's taste test: appeal 1-5, a fair price, and a couple of notes. Deterministic. */
export function tasteOf(parts) {
  if (!parts.length) return { appeal: 0, fair: 0, notes: [] };
  let sum = 0, best = null, worst = null;
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const v = PAIRS[pairKey(parts[i], parts[j])] ?? 0;
    sum += v;
    if (!best || v > best.v) best = { v, a: parts[i], b: parts[j] };
    if (!worst || v < worst.v) worst = { v, a: parts[i], b: parts[j] };
  }
  const n = parts.length, pairs = n * (n - 1) / 2;
  const mains = parts.filter(p => MAINS.has(p)).length;
  let appeal = n === 1 ? 2.6 : 2.7 + 0.9 * sum / Math.pow(pairs, 0.6) - 0.45 * Math.max(0, mains - 2);
  appeal = Math.round(Math.max(1, Math.min(5, appeal)) * 10) / 10;
  const value = parts.reduce((a, p) => a + FLAVOR_VALUE[p], 0);
  const fair = Math.max(3, Math.round(value * (0.75 + appeal * 0.13)));
  const nm = id => ITEMS[id].name.toLowerCase();
  const notes = [];
  if (best && best.v >= 1.5) notes.push(`${cap(nm(best.a))} with ${nm(best.b)}: a classic.`);
  else if (best && best.v >= 1) notes.push(`${cap(nm(best.a))} and ${nm(best.b)} work nicely.`);
  if (worst && worst.v <= -1.5) notes.push(`${cap(nm(worst.a))} with ${nm(worst.b)}? That clashes.`);
  else if (worst && worst.v <= -1) notes.push(`${cap(nm(worst.a))} and ${nm(worst.b)} don’t really go.`);
  if (mains > 2) notes.push('Too many big things on one plate.');
  if (n === 1) notes.push('A bit plain on its own.');
  notes.push(appeal >= 4.3 ? 'Chef’s kiss. This could be a hit.' : appeal >= 3.5 ? 'Tasty. Guests will like it.' : appeal >= 2.6 ? 'It’s… fine.' : 'Honestly? Nobody wants this.');
  return { appeal, fair, notes };
}
const cap = t => t[0].toUpperCase() + t.slice(1);
export const CUSTOM_REVIEWS = {
  good: ['The {n} is incredible. Who came up with that?', 'Came back just for the {n}.', 'Order the {n}. Trust me.', 'The {n} should be famous.'],
  ok: ['The {n} was interesting.', 'Tried the {n}. Not bad!'],
  bad: ['The {n}... why?', 'Whoever invented the {n} owes me a refund.', 'I regret ordering the {n}.'],
  pricey: ['Way too much money for the {n}.', 'The {n} is a rip-off.'],
};

// ------------------------------------------------------------------ health inspector
export const INSPECTOR = { fromDay: 3, chance: 0.22, stops: 3, perStop: 5 };
export const GRADE_EFFECT = { A: 0.08, B: 0, C: -0.12 };

// ------------------------------------------------------------------ staff growth: personalities and levels
export const TRAITS = {
  speedy:    { name: 'Speedy', icon: '👟', desc: 'Walks 15% faster.' },
  nimble:    { name: 'Nimble hands', icon: '🙌', desc: 'Chops and washes 20% faster.' },
  cheerful:  { name: 'Cheerful', icon: '😄', desc: 'Guests tip 6% more on days they work.' },
  quick:     { name: 'Quick learner', icon: '📚', desc: 'Gains experience 50% faster.' },
  nightowl:  { name: 'Night owl', icon: '🦉', desc: '15% faster from 5 pm.' },
  earlybird: { name: 'Early bird', icon: '🐦', desc: '15% faster until 2 pm.' },
};
export const TRAIT_IDS = Object.keys(TRAITS);
export const LEVEL_XP = [0, 20, 50, 100, 180];   // experience needed for levels 1..5
export const LEVEL_BONUS = 0.06;                 // speed + work rate per level above 1
export const LEVEL_WAGE = 5;                     // extra wage per level above 1
export const ROLE_XP = { cook: 60, waiter: 65, host: 20, washer: 50 }; // actions in a typical busy day (= 10 xp)
export function levelOf(xp) { let l = 1; while (l < LEVEL_XP.length && xp >= LEVEL_XP[l]) l++; return l; }

// ------------------------------------------------------------------ kitchen fires
export const FIRE = { after: 10, spread: 15, rep: 0.05, panic: 1.6 }; // burnt food left this long catches fire; fire jumps to the next station

// ------------------------------------------------------------------ guest stories (short arcs over several visits)
// need: stars to succeed (default 4). table: they want the table they had on the first visit. retry: a failed stage comes back later.
export const STORIES = {
  date: { title: 'The first date', icon: '💕', cast: ['Sam', 'Alex'], seeds: [3101, 3102], fromDay: 2, gap: 3, patience: 1.2,
    stages: [
      { arrive: 'Sam and Alex are here on a first date! Make it a night to remember (4★ or better).',
        ok: 'The first date went brilliantly. Sam and Alex left holding hands.', bad: 'The date fell flat. Sam and Alex left separately.', end: true },
      { arrive: 'Sam and Alex are back for their anniversary. They’d love their old table ({table}).', table: true, retry: true,
        ok: 'A perfect anniversary at their table.', bad: 'Not quite the anniversary they hoped for.' },
      { arrive: 'Sam has a ring in their pocket… Seat them at their table ({table}) and make tonight perfect (4.5★)!', table: true, need: 4.5, retry: true,
        ok: '💍 Alex said yes! Sam and Alex got engaged at your restaurant.', bad: 'Sam lost their nerve. Maybe next time…',
        headline: 'Engaged at Order Up!', story: 'Sam and Alex, who had their first date at Order Up!, got engaged at the very same table last night.' },
    ] },
  grump: { title: 'The grump', icon: '😤', cast: ['Henderson'], seeds: [3201], fromDay: 3, gap: 2, patience: 0.75,
    stages: [1, 2, 3].map(n => ({
      arrive: n === 1 ? 'Mr. Henderson is here. He hates everything. Impress him three times and he might change his mind.' : `Mr. Henderson is back (${n - 1}/3 won over). He still looks grumpy.`,
      retry: true, ok: n < 3 ? `Mr. Henderson almost smiled. (${n}/3)` : 'Mr. Henderson wrote a glowing letter to the paper. He’s a regular now!',
      bad: 'Mr. Henderson grumbled all the way out the door.',
      ...(n === 3 ? { headline: 'Local grump: “Best meal of my life”', story: 'Mr. Henderson, known for complaining about everything, wrote to The Daily Dish to praise Order Up!. “I have no complaints,” he admitted.' } : {}),
    })) },
  blogger: { title: 'The food blogger', icon: '📱', cast: ['Priya'], seeds: [3301], fromDay: 4, gap: 3, patience: 1.1,
    stages: [
      { arrive: 'Priya from @priyaeats (200k followers) just walked in. A 4.5★ meal could go viral!', need: 4.5, end: true,
        ok: 'Priya’s post about you is going viral! Expect crowds tomorrow.', bad: 'Priya’s post was… lukewarm.',
        headline: '@priyaeats: “Order Up! is a must”', story: 'Food blogger Priya’s post about Order Up! has been shared thousands of times. Expect queues today.' },
    ] },
  kid: { title: 'Birthday kid', icon: '🎂', cast: ['Leo', 'Dana'], seeds: [3401, 3402], fromDay: 3, gap: 4, patience: 1.2,
    stages: [
      { arrive: 'Leo is here with Dana for a birthday treat. Make it special!', retry: true, ok: 'Leo had the best birthday ever.', bad: 'Leo looked a bit disappointed.' },
      { arrive: 'Leo is back! “This is my favourite restaurant,” Leo tells Dana.', retry: true, ok: 'Leo drew a picture of your restaurant.', bad: 'Not Leo’s best visit.' },
      { arrive: 'Leo is all grown up and here with Dana for one more meal…', retry: true,
        ok: 'Leo asked for a summer job, and you said yes! Leo joins your team.', bad: 'Leo seemed nervous and left early.',
        headline: 'From birthday kid to new hire', story: 'Leo, who has celebrated birthdays at Order Up! for years, starts work there today.' },
    ] },
};
export const STORY_ORDER = ['date', 'grump', 'kid', 'blogger'];

// ------------------------------------------------------------------ daily challenge (same day for everyone, by UTC date)
export const CHALLENGES = [
  { id: 'solo', name: 'Solo shift', blurb: 'Just you, four tables and the basics. How much can one chef do?',
    save: { money: 300, rep: 3.6, owned: ['t4', 'board2'], menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad'], staff: [] } },
  { id: 'team', name: 'Full team', blurb: 'A full crew and a bigger menu. Keep everyone busy and the tables turning.',
    save: { money: 300, rep: 4.0, owned: ['t4', 't5', 't6', 'grill2', 'fryer2', 'board2', 'stove1', 'pass4'], menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo', 'deluxe', 'soup', 'pasta'],
      staff: [['host', 11], ['waiter', 22], ['washer', 33], ['cook', 44], ['cook', 55]] } },
  { id: 'chef', name: 'Head chef', blurb: 'Two waiters run the floor. You’re the only one cooking. Fast hands!',
    save: { money: 300, rep: 3.9, owned: ['t4', 't5', 'grill2', 'fryer2', 'board2', 'stove1'], menu: ['burger', 'fries', 'drink', 'cheeseburger', 'salad', 'combo', 'soup'],
      staff: [['waiter', 23], ['waiter', 24], ['washer', 35]] } },
];
export function dateSeed(date) { let h = 2166136261; for (const ch of 'orderup:' + date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; }
export function challengeFor(date) {
  const seed = dateSeed(date);
  const c = CHALLENGES[seed % CHALLENGES.length];
  const weather = ['sunny', 'rain', 'heat', 'cold', 'festival'][(seed >>> 8) % 5];
  const day = 3 + ((seed >>> 12) % 5);
  const staff = (c.save.staff || []).map(([role, s], i) => ({ id: 'd' + i, role, name: FIRST_NAMES[s % FIRST_NAMES.length], seed: s }));
  return { date, seed, id: c.id, name: c.name, blurb: c.blurb, weather, save: { v: 1, ...c.save, staff, day, counts: { plates: 2 }, worldSeed: seed } };
}
export function challengeScore(s) {
  const takings = Math.round(s.revenue + s.tips);
  const parts = [['Takings', takings], ['Guests served', s.served * 10], ['Walk-outs', -s.walkouts * 15], ['Fires', -(s.fires || 0) * 50]];
  return { total: parts.reduce((a, [, v]) => a + v, 0), parts };
}
