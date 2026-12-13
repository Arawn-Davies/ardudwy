/**
 * What people say. Each conversation is a small tree: a node is a line and up
 * to four replies; a reply leads to another node or asks the game to act.
 * Everyone here is generic: no real people.
 */

import type { SubstanceId } from "../items/substances";

export type Action = "end" | "beg" | "insult" | "buy" | "wanted" | "round";
export type Choice = { text: string; next?: string; action?: Action };
export type Node = { say: string; choices: Choice[] };
export type Tree = Record<string, Node>;

const pick = <T>(list: T[], seed: number, salt = 0) => list[Math.abs(Math.imul(seed + 1, 2654435761) ^ (salt * 97)) % list.length];

const GREETINGS = ["Shwmae!", "Su'mae.", "Prynhawn da.", "Alright?", "Iawn?", "Hiya.", "S'mae, how's it going?", "Hello there."];
const TIPS = [
  "The castle, up on the rock. Edward the First had it built, back in twelve-eighties.",
  "Down to the beach. Follow the path past the golf course and over the dunes.",
  "Walk up Ffordd Pen Llech if your legs are up to it. Steepest road you'll find.",
  "The view from the top of town, across to the mountains. Best on a clear day.",
  "The station's down on the flat, if you're heading up the coast.",
];
const CHEERIO = ["Ta-ra.", "Hwyl!", "See you.", "Take care now."];

/** Your state of mind: how drunk (0 to 1) and what you're on (strongest first). */
export type Mind = { drunk: number; on: SubstanceId[] };

/** How you talk in a given state, and what people make of it. */
type Voice = { you: (text: string, i: number) => string; local: string[]; police: string[] };

const slur = (t: string) =>
  t.replace(/s(?=[aeiou ]|$)/gi, (m) => (m === "S" ? "Sh" : "sh")).replace(/([.?!])$/, "... *hic*$1");

const VOICES: Record<SubstanceId | "drunk", Voice> = {
  drunk: {
    you: (t) => slur(t),
    local: ["You've had a few, haven't you?", "Steady on, butt. Mind the kerb.", "Been on the pop, have we?"],
    police: ["Have you been drinking, sir?", "You're in a state. Had a few, have we?"],
  },
  cannabis: {
    you: (t, i) => (i === 0 ? `Duuude... ${t.toLowerCase()} Also, crisps?` : `${t.replace(/[.?!]$/, "")}... man.`),
    local: ["You smell like a festival.", "Your eyes are like two pickled onions, love.", "Someone's been at the herbal tea."],
    police: ["Is that cannabis I can smell?", "Your eyes are very red. Taken something, have you?"],
  },
  cocaine: {
    you: (t, i) => (i === 0 ? `${t.toUpperCase()} I've got IDEAS. Loads. Do you want to hear them?` : `${t} Yeah? Yeah. Yeah!`),
    local: ["Calm down, you're grinding your teeth.", "Why are you sniffing like that?", "You're talking at a hundred mile an hour."],
    police: ["You keep sniffing. What have you taken?", "Your pupils are like dinner plates. Taken something?"],
  },
  speed: {
    you: (t) => `${t} ${t} Sorry. ${t}`,
    local: ["Slow down, I can't follow you.", "You've not slept in days, have you?"],
    police: ["You're very jittery. Taken anything today?"],
  },
  mdma: {
    you: (t, i) => (i === 0 ? `I love this town. I love YOU. ${t}` : `${t} You're gorgeous, you are.`),
    local: ["Get off, you're hugging me!", "Somebody's loved up.", "Your jaw's going like a cement mixer."],
    police: ["You're sweating and grinning. What have you taken?"],
  },
  ketamine: {
    you: (t) => `...${t.toLowerCase().replace(/[.?!]$/, "")}... is that... a wall...`,
    local: ["Are you all right? You've gone very far away.", "Hello? Anyone in there?"],
    police: ["You're barely standing. What have you taken?"],
  },
  heroin: {
    you: (t) => `mm... ${t.toLowerCase().replace(/[.?!]$/, "")}... mm`,
    local: ["You're nodding off on your feet.", "You look terrible, love. Do you need help?"],
    police: ["Pin-prick pupils. Taken something, have you?"],
  },
  lsd: {
    you: (t, i) => (i === 0 ? `The castle is breathing. ${t}` : `${t} The colours! Can you hear the colours?`),
    local: ["The castle is not breathing. Go home.", "What are you staring at? There's nothing there."],
    police: ["What are you staring at? Your eyes are huge. Taken something?"],
  },
  mushrooms: {
    you: (t, i) => (i === 0 ? `The sheep told me to ask you: ${t.toLowerCase()}` : `${t} The hills have faces.`),
    local: ["The sheep did not tell you anything.", "You've been picking mushrooms up the mountain, haven't you?"],
    police: ["Picked a few mushrooms, have we? You're in a right state."],
  },
};

/** The voice for your state: the strongest thing you're on, else drink if you've had enough. */
function voiceOf(mind: Mind | undefined): Voice | undefined {
  if (!mind) return undefined;
  if (mind.on.length) return VOICES[mind.on[0]];
  return mind.drunk >= 0.3 ? VOICES.drunk : undefined;
}

/** A conversation with someone of `kind`; `seed` varies what they say; `mind` is your state. */
/** Who you're talking to: out on the street, at home, at work, or propping up the bar. */
export type Speaker = "local" | "dealer" | "police" | "resident" | "worker" | "regular";

export function treeFor(
  kind: Speaker,
  seed: number,
  ctx: { offer?: string; price?: number; mind?: Mind },
): Tree {
  const tree = soberTree(kind, seed, ctx);
  const voice = voiceOf(ctx.mind);
  if (!voice) return tree;
  // you say things differently, and they notice: same replies, same outcomes
  for (const node of Object.values(tree)) node.choices = node.choices.map((c, i) => ({ ...c, text: voice.you(c.text, i) }));
  const remark = pick(kind === "police" ? voice.police : voice.local, seed, 5);
  tree.start = { ...tree.start, say: `${remark} ${tree.start.say}` };
  return tree;
}

function soberTree(kind: Speaker, seed: number, ctx: { offer?: string; price?: number }): Tree {
  if (kind === "resident") return residentTree(seed);
  if (kind === "worker") return workerTree(seed);
  if (kind === "regular") return regularTree(seed);
  const bye = pick(CHEERIO, seed, 3);
  if (kind === "dealer") {
    return {
      start: {
        say: pick(["You after something?", "Psst. Need anything?", "Looking for something, are you?"], seed),
        choices: [
          { text: "What have you got?", next: "offer" },
          { text: "No, you're all right.", action: "end" },
          { text: "Get lost.", action: "insult" },
        ],
      },
      offer: {
        say: `${ctx.offer ?? "Something nice"}, £${ctx.price ?? "?"}. Can't say fairer than that.`,
        choices: [
          { text: "Go on then.", action: "buy" },
          { text: "Not today.", action: "end" },
        ],
      },
    };
  }
  if (kind === "police") {
    return {
      start: {
        say: pick(["Everything all right?", "Afternoon. Keeping out of trouble?", "Can I help you?"], seed),
        choices: [
          { text: "Am I in any trouble?", action: "wanted" },
          { text: "Just passing, officer.", action: "end" },
          { text: "Mind your own business.", action: "insult" },
        ],
      },
    };
  }
  return {
    start: {
      say: pick(GREETINGS, seed),
      choices: [
        { text: "Anywhere good to go round here?", next: "tip" },
        { text: "Got any spare change?", action: "beg" },
        { text: "What are you looking at?", action: "insult" },
        { text: bye, action: "end" },
      ],
    },
    tip: {
      say: pick(TIPS, seed, 1),
      choices: [
        { text: "Diolch, I'll have a look.", action: "end" },
        { text: "Anything else?", next: "tip2" },
      ],
    },
    tip2: {
      say: pick(TIPS, seed, 2),
      choices: [{ text: "Diolch.", action: "end" }],
    },
  };
}

/** Reply `index` at `node`: where the conversation goes next, or what the game should do. */
export function choose(tree: Tree, node: string, index: number): { node?: string; action?: Action } {
  const c = tree[node]?.choices[index];
  if (!c) return {};
  return c.next ? { node: c.next } : { action: c.action };
}

// Indoors: people at home, at work, and in the pub

const STARTLED = [
  "Who let you in?!",
  "Oh! You gave me a fright, coming in like that.",
  "Are you the one about the boiler? You're three weeks late.",
  "If you're selling something, we're not interested.",
  "Shut the door, you're letting the heat out.",
  "Duw, I didn't hear you knock.",
];
const TEA = [
  "Go on then. Milk and two, is it? Sit by there.",
  "Kettle's just boiled. Mind the dog, he bites.",
  "I've only got the cheap bags, mind. Don't tell anyone.",
];
const GOSSIP = [
  "Her at number nine's got a new car again. Where's the money coming from, that's what I want to know.",
  "Train was late again this morning. Ninety-six times out of a hundred, I swear.",
  "Somebody's been feeding the sheep chips down by the beach. They follow the bus now.",
  "They lit the castle up lovely last night. You could see it from Porthmadog.",
  "Planes out of Llanbedr have been flying low again. Shook the plates off the dresser.",
  "Bridge at Penrhyn was shut for weeks. Telecoms, they said. Telecoms!",
];
const HOME = [
  "Thank you. My mam's, this was. Seventy years in this family.",
  "Damp, mind. It's always damp. Everything's damp here.",
  "It's alright. Bit of a view of the castle if you lean out the bathroom window.",
];

function residentTree(seed: number): Tree {
  return {
    start: {
      say: pick(STARTLED, seed),
      choices: [
        { text: "Sorry, wrong house.", action: "end" },
        { text: "Any chance of a cuppa?", next: "tea" },
        { text: "Nice place you've got.", next: "home" },
        { text: "Got any spare change?", action: "beg" },
      ],
    },
    tea: {
      say: pick(TEA, seed, 1),
      choices: [
        { text: "Diolch. Any news?", next: "gossip" },
        { text: "Actually, I'd better be off.", action: "end" },
      ],
    },
    home: {
      say: pick(HOME, seed, 2),
      choices: [
        { text: "Heard anything interesting lately?", next: "gossip" },
        { text: "What are you looking at?", action: "insult" },
        { text: "I'll leave you be.", action: "end" },
      ],
    },
    gossip: {
      say: pick(GOSSIP, seed, 3),
      choices: [
        { text: "Anything else?", next: "gossip2" },
        { text: "Ta-ra.", action: "end" },
      ],
    },
    gossip2: { say: pick(GOSSIP, seed, 4), choices: [{ text: "Right, I'm off.", action: "end" }] },
  };
}

const SHOP = [
  "Can I help you there?",
  "We close at five, just so you know.",
  "Are you looking for anything in particular?",
  "Bore da. Mind the step.",
];
const SELLS = [
  "Bit of everything. Bread, milk, buckets and spades, lottery tickets. Batteries are behind the counter, people kept pinching them.",
  "Paperwork, mostly. Nobody comes in here for fun.",
  "Postcards of the castle, fudge, and a tea towel with a sheep on it. Twelve pound.",
]
const JOBS = [
  "Jobs? We can't afford the one we've got.",
  "Try the chip shop in Porthmadog, they're always short in summer.",
  "Fill in a form. We'll lose it, but fill it in.",
];

function workerTree(seed: number): Tree {
  return {
    start: {
      say: pick(SHOP, seed),
      choices: [
        { text: "Just looking, diolch.", action: "end" },
        { text: "What do you sell here?", next: "sells" },
        { text: "Any jobs going?", next: "job" },
        { text: "Hand over the till.", action: "insult" },
      ],
    },
    sells: { say: pick(SELLS, seed, 1), choices: [{ text: "I'll have a think.", action: "end" }, { text: "Any jobs going?", next: "job" }] },
    job: { say: pick(JOBS, seed, 2), choices: [{ text: "Fair enough.", action: "end" }] },
  };
}

const CRAIC = [
  "Ah, look who it is! Pull up a stool.",
  "You're just in time, Dai's about to tell the one about the sheep again.",
  "Sit down, sit down, we're arguing about the rugby.",
  "Iechyd da! Who's buying?",
  "Don't mind him, he's been here since dinner time.",
];
const STORIES = [
  "So there's Gwyn, right, three pints in, swears blind he can swim to Ynys Gifftan. Coastguard had to fetch him off a sandbank in his pants.",
  "My uncle drove the train to Pwllheli for thirty years. Never once on time. Proudest man you ever met.",
  "Rail replacement bus took the wrong turn at Talsarnau and ended up at the bottom of someone's drive. Whole bus cheered.",
  "Last summer a tourist asked me which way the castle was. Standing right under it, he was. Right under it.",
  "Pont Briwet, they shut it. I drove the long way round for weeks. Forty minutes to go a mile and a half.",
  "Mari's sheepdog won the trials at the show and then ate the rosette. Still counts, she says.",
];
const JOKES = [
  "What do you call a sheep with no legs? A cloud. Go on, laugh.",
  "Why don't Welsh trains ever get lost? Because they never leave the station!",
  "My wife said I should do lunges to stay in shape. That would be a big step forward.",
  "What's the difference between a Cardi and a coconut? You can get a drink out of a coconut. Don't tell Huw, he's from Aberaeron.",
  "I told the barman a joke about the train. He said it'd arrive eventually.",
];
const BANTER = [
  "Wales will win the Six Nations. Mark my words. Mark them.",
  "Best chips are in Porthmadog, and I'll fight anyone who says otherwise.",
  "Rain's coming in from Llŷn. You can smell it.",
  "Thirty-one years I've been coming in here. Still haven't got a tab.",
];

function regularTree(seed: number): Tree {
  return {
    start: {
      say: pick(CRAIC, seed),
      choices: [
        { text: "Go on, tell us a story.", next: "story" },
        { text: "Heard any good jokes?", next: "joke" },
        { text: "I'll get a round in. (£12)", action: "round" },
        { text: "I'll leave you to it.", action: "end" },
      ],
    },
    story: {
      say: pick(STORIES, seed, 1),
      choices: [
        { text: "No way! Another one?", next: "story2" },
        { text: "Got any jokes?", next: "joke" },
        { text: "What's your take on the rugby?", next: "banter" },
        { text: "Iechyd da.", action: "end" },
      ],
    },
    story2: {
      say: pick(STORIES, seed, 2),
      choices: [
        { text: "That's brilliant. A joke now!", next: "joke" },
        { text: "Round's on me. (£12)", action: "round" },
        { text: "Iechyd da.", action: "end" },
      ],
    },
    joke: {
      say: pick(JOKES, seed, 3),
      choices: [
        { text: "Groan. Another!", next: "joke2" },
        { text: "Tell us a story instead.", next: "story" },
        { text: "That's awful. Cheers.", action: "end" },
      ],
    },
    joke2: {
      say: pick(JOKES, seed, 4),
      choices: [
        { text: "You should be on the telly.", next: "banter" },
        { text: "I'm off.", action: "end" },
      ],
    },
    banter: {
      say: pick(BANTER, seed, 5),
      choices: [
        { text: "You're not wrong.", action: "end" },
        { text: "Rubbish!", action: "insult" },
        { text: "I'll get a round in. (£12)", action: "round" },
      ],
    },
  };
}
