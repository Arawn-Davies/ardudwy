/**
 * What people say. Each conversation is a small tree: a node is a line and up
 * to four replies; a reply leads to another node or asks the game to act.
 * Everyone here is generic: no real people.
 */

import type { SubstanceId } from "../items/substances";

export type Action = "end" | "beg" | "insult" | "buy" | "wanted";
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
export function treeFor(
  kind: "local" | "dealer" | "police",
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

function soberTree(kind: "local" | "dealer" | "police", seed: number, ctx: { offer?: string; price?: number }): Tree {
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
