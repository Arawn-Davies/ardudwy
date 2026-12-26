import { complete } from "../game/commands";

/**
 * The command console: ` (or /) opens it; type a command, Enter runs it; Up and Down go back through what
 * you've typed, Tab finishes a command's name, Escape (or `) closes it. While it's open the simulation continues
 * and nothing you type reaches it.
 */
export function createConsole(run: (line: string) => string[]) {
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;left:16px;right:16px;bottom:16px;max-width:860px;display:none;flex-direction:column;z-index:40;" +
    "background:rgba(12,16,20,.88);border:1px solid rgba(255,255,255,.18);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.5);" +
    "font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#d8e2ea;backdrop-filter:blur(6px);";
  const log = document.createElement("div");
  log.style.cssText = "padding:10px 14px 4px;max-height:40vh;overflow-y:auto;white-space:pre-wrap;";
  const row = document.createElement("div");
  row.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px 14px;border-top:1px solid rgba(255,255,255,.12);";
  const prompt = document.createElement("span");
  prompt.textContent = ">";
  prompt.style.color = "#7fd4ff";
  const input = document.createElement("input");
  input.type = "text";
  input.spellcheck = false;
  input.autocomplete = "off";
  input.placeholder = "Chat or type /help";
  input.style.cssText = "flex:1;background:transparent;border:none;outline:none;color:#fff;font:inherit;";
  row.append(prompt, input);
  root.append(log, row);
  document.body.appendChild(root);

  const history: string[] = [];
  let back = 0; // how far back through the history Up has gone
  const print = (text: string, colour = "#d8e2ea") => {
    const line = document.createElement("div");
    line.textContent = text;
    line.style.color = colour;
    log.appendChild(line);
    while (log.children.length > 200) log.firstChild?.remove();
    log.scrollTop = log.scrollHeight;
  };
  print("Local chat · /help for commands · Escape to close", "#7fd4ff");

  let open = false;
  const api = {
    isOpen: () => open,
    open(prefix = "") {
      open = true;
      root.style.display = "flex";
      if (document.pointerLockElement) document.exitPointerLock();
      input.value = prefix;
      back = 0;
      input.focus();
    },
    close() {
      open = false;
      root.style.display = "none";
      input.blur();
    },
    clear() {
      log.replaceChildren();
    },
  };

  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // typing is for the console, not the game
    if (e.code === "Escape" || e.code === "Backquote") {
      e.preventDefault();
      api.close();
    } else if (e.code === "Enter") {
      const line = input.value.trim();
      input.value = "";
      back = 0;
      if (!line) return;
      history.push(line);
      if (history.length > 100) history.shift();
      if (!line.startsWith("/")) return print(`You · ${line}`);
      print(`> ${line}`, "#7fd4ff");
      for (const out of run(line)) print(out, out.startsWith("!") ? "#ff8a7a" : "#d8e2ea");
    } else if (e.code === "ArrowUp" || e.code === "ArrowDown") {
      e.preventDefault();
      back = Math.max(0, Math.min(history.length, back + (e.code === "ArrowUp" ? 1 : -1)));
      input.value = back ? history[history.length - back] : "";
    } else if (e.code === "Tab") {
      e.preventDefault();
      if (input.value.startsWith("/")) input.value = complete(input.value);
    }
  });
  // (letting go of a key isn't stopped: a key held as the console opened must still let go in the game, or
  // you'd walk on when it closes)
  // clicked away (back into the game): the console closes, rather than staying open with your keys
  // going to the game
  input.addEventListener("blur", () => {
    if (open) api.close();
  });
  return api;
}
