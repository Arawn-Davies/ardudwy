/**
 * What people say. Each conversation is a small tree: a node is a line and up
 * to four replies; a reply leads to another node or asks the game to act.
 * Everyone here is generic: no real people.
 */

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

/** A conversation with someone of `kind`; `seed` varies what they say. */
export function treeFor(
  kind: "local" | "dealer" | "police",
  seed: number,
  ctx: { offer?: string; price?: number },
): Tree {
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
