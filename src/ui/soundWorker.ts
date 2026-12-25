// The sounds made off the game's own thread, a take at a time as they're asked for (audio/render.ts).
import { TAKES } from "../audio/catalogue";
import { renderTake } from "../audio/render";

const post = self as unknown as { postMessage(message: unknown, transfer: Transferable[]): void; onmessage: (e: MessageEvent<number>) => void };
post.onmessage = (e) => {
  const { name, take } = TAKES[e.data];
  const samples = renderTake(name, take);
  post.postMessage({ take: e.data, samples }, [samples.buffer]);
};
