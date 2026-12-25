const TRIES = 5;
const FIRST_WAIT = 500; // ms, then twice as long each time: about ten seconds in all

/** A server too busy, or something in front of it that is: worth asking again. Not a file that isn't there. */
const passing = (status: number) => status === 408 || status === 429 || status >= 500;

/**
 * Fetch `url`, asking again if it's refused for now or the connection drops: the first visit after a deploy asks for
 * dozens of new files at once, and some are answered 503. Throws once it's out of tries, or straight away for a file
 * that isn't there.
 */
export async function fetchAgain(url: string): Promise<Response> {
  for (let n = 1; ; n++) {
    let failed: unknown;
    try {
      const r = await fetch(url);
      if (r.ok) return r;
      failed = new Error(`HTTP ${r.status}`);
      if (!passing(r.status)) n = TRIES;
    } catch (e) {
      failed = e; // (the connection dropped)
    }
    if (n >= TRIES) throw failed;
    // (up to half as long again, by chance: files refused together don't all come back together)
    const wait = FIRST_WAIT * 2 ** (n - 1) * (1 + Math.random() / 2);
    await new Promise((done) => setTimeout(done, wait));
  }
}
