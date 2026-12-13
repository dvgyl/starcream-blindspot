import "./journey.css";
import type { FrameInput, Instrument } from "../app/instrument.ts";
import {
  achieved, atlasLayout, challenge, chamberAt, chapters, completion, count, destinations, flightSeconds, hintMove, initialJourney,
  move, practiceTable, progressIn, puzzle, restoreProgress, resumeAt, targetFor, tasks, undo,
} from "../app/journey.ts";
import type { Board, Challenge, Journey } from "../app/journey.ts";
import { INITIAL_STATE } from "../app/state.ts";
import type { AppStore } from "../app/state.ts";
import type { Foley } from "../observatory/foley.ts";
import { flyout } from "./chrome.ts";
import { control, el, label, text } from "./presentation.ts";

interface Pilot {
  read(): FrameInput;
  draw(): void;
  instrument(next: Instrument): void;
  centre(): void;
  preference(key: string, value?: string): string | null;
}

function stars(element: HTMLElement, mask: number, active = -1) {
  if (!element.childElementCount) element.replaceChildren(...Array.from({ length: 4 }, () => label("b", "")));
  Array.from(element.children).forEach((b, i) => {
    b.classList.toggle("lit", !!(mask & (1 << i)));
    b.classList.toggle("now", active === i);
  });
}

export function journey(store: AppStore, sound: Foley, pilot: Pilot) {
  const root = document.documentElement;
  const atlas = el<HTMLDialogElement>("atlas");
  const hint = el("hint");
  const task = control("task");
  const chapter = control("chapter");
  const purpose = el("purpose");

  function showPurpose(open: boolean) {
    purpose.hidden = !open;
    chapter.setAttribute("aria-expanded", String(open));
    if (open) {
      hint.hidden = true;
      if (!state.won) task.setAttribute("aria-expanded", "false");
    }
  }
  const tokens = el("tokens");
  const save = "journey.1";
  let state: Journey = { ...initialJourney, progress: restoreProgress(pilot.preference(save)) };
  let before: FrameInput | undefined;
  let flight = 0;
  let lastCue = "";
  let lastBoard: Board | undefined;
  let suggested = 0;
  let advancing = false;

  const buttons = destinations.map((name, index) => {
    const button = document.createElement("button");
    button.className = "map-node";
    button.dataset.chapter = String(index);
    button.append(label("i", "", "flat-world"), label("strong", name), label("span", "", "map-stars"));
    const focus = () => highlight(index);
    button.onpointerenter = focus;
    button.onfocus = focus;
    button.onpointerleave = () => highlight(-1);
    button.onblur = () => highlight(-1);
    button.onclick = () => depart(resumeAt(state.progress, index));
    el("destinations").append(button);
    return button;
  });

  function placeButtons() {
    const { radius, points } = atlasLayout(atlas.clientWidth, atlas.clientHeight);
    atlas.style.setProperty("--radius", radius + "px");
    buttons.forEach((b, i) => {
      const p = points[i]!;
      b.style.left = p.x + "px";
      b.style.top = p.y + "px";
    });
  }
  new ResizeObserver(placeButtons).observe(atlas);

  function highlight(focus: number) {
    if (!state.atlas || state.landing >= 0 || state.focus === focus) return;
    state = { ...state, focus };
    pilot.draw();
  }

  function open(next = resumeAt(state.progress)) {
    if (state.atlas || store.getState().userTables.status === "reading") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    flyout();
    hint.hidden = true;
    suggested = next;
    const finished = state.progress === completion;
    const resume = state.step >= 0 && !state.won;
    state = { ...state, atlas: true, focus: -1, landing: -1 };
    root.dataset.atlas = "true";
    atlas.classList.toggle("complete", finished);
    control("finish-proof").hidden = !finished || !state.won || state.step !== 15;
    atlas.classList.remove("leaving");
    text(el("atlas-name"), finished ? "Journey complete" : "Star atlas");
    text(el("atlas-progress"), state.challenge && resume ? "Challenge · " + (Math.floor(state.step / 4) + 1) + " / 4"
      : count(state.progress) + " / " + tasks.length + " discoveries");
    text(el("begin").querySelector("span")!, resume ? "Resume journey" : finished && pilot.read().observations ? "New challenge" : finished ? "Play again" : state.progress ? "Continue journey" : "Begin journey");
    buttons.forEach((button, i) => {
      const mask = progressIn(state.progress, i);
      const n = count(mask);
      stars(button.querySelector(".map-stars")!, mask);
      button.setAttribute("aria-label", destinations[i] + ", " + n + " of 4. " + (n === 4 ? "Play again" : "Explore"));
      button.dataset.cleared = String(n === 4);
    });
    // The resize observer positions the buttons before the first paint.
    atlas.showModal();
    sound.travel();
    pilot.draw();
  }

  function dismiss() {
    window.clearTimeout(flight);
    advancing = false;
    state = { ...state, atlas: false, focus: -1, landing: -1 };
    delete root.dataset.atlas;
    atlas.close();
  }

  function close() {
    dismiss();
    pilot.draw();
  }

  function exit() {
    if (state.atlas) dismiss();
    state = { ...initialJourney, progress: state.progress };
    if (!before) { pilot.draw(); return; }
    const original = before;
    before = undefined;
    const { daylight, space, reduced } = pilot.read().instrument;
    pilot.instrument({ ...original.instrument, daylight, space, reduced, inspecting: false, common: false });
    flyout();
    store.setExploration(original.app);
    pilot.centre();
  }

  function depart(step: number, run?: Challenge) {
    if (state.landing !== -1) return;
    window.clearTimeout(flight);
    if (state.step === step && !state.won && run === state.challenge) { close(); return; }
    const landing = Math.floor(step / 4);
    state = { ...state, landing, focus: landing };
    atlas.classList.add("leaving");
    sound.travel();
    pilot.draw();
    const land = () => {
      dismiss();
      start(step, run);
    };
    if (pilot.read().instrument.reduced) land();
    else flight = window.setTimeout(land, 1000 * flightSeconds);
  }

  function start(step: number, run?: Challenge) {
    const f = pilot.read();
    showPurpose(false);
    before ??= f;
    const chamber = chamberAt(step);
    const previous = state.step;
    const board = step >= 13 ? run?.board ?? puzzle(step - 13) : undefined;
    state = { ...state, step, board, won: false, challenge: run };
    const probe = [.225, 233 / 499, 233 / 499, 233 / 499, .1, .295 / .7, .295 / .7, .295 / .7, .78, 0, 1, .54, .45, .5, .5, .5][step]!;
    const keepOpen = run ? !board : step === 9 && previous === 8 && f.instrument.inspecting;
    flyout(keepOpen ? "adjustments" : "");
    hint.hidden = true;
    pilot.instrument({
      ...f.instrument, probe, inspecting: keepOpen, common: false,
      slope: run?.slope ?? (step === 6 ? 2 : 0), star: run?.star ?? (step === 11 ? "star14" : "heavy"), bracket: "variable",
    });
    if (board) check(board);
    else {
      const pulsarStage = step === 2 ? "keep-dropped-bin" : step === 3 ? "mass-transfer" : "official";
      const cosmoCatalog = run?.catalog ?? "Pantheon";
      const same = f.app.chamber === chamber && f.app.pulsarStage === pulsarStage && f.app.cosmoCatalog === cosmoCatalog &&
        !f.app.tampered && !f.app.imported && f.app.userTables.status === "example" && f.app.tablesExample === "galton" && !f.app.cellMovement;
      if (same) pilot.draw();
      else store.setExploration({ ...INITIAL_STATE, chamber, pulsarStage, cosmoCatalog });
    }
    if (previous < 0 || Math.floor(step / 4) !== Math.floor(previous / 4)) pilot.centre();
    task.focus({ preventScroll: true });
  }

  function check(board: Board) {
    state = { ...state, board, won: false };
    hint.hidden = true;
    store.loadUserTables(state.challenge ? "Challenge" : "Practice " + (state.step - 12), practiceTable(board), "json");
  }

  function token(index: number, to?: number) {
    const b = state.board;
    if (!b || state.won || state.atlas || b.gold[index] === undefined) return;
    if (to !== undefined || b.picked >= 0 && b.picked !== index) {
      const next = to === undefined ? move(b, b.picked, index) : move(b, index, to);
      if (b !== next) {
        sound.click(0, 1.09);
        sound.click(.28, .9);
        check(next);
      }
    } else {
      if (!b.gold[index]) return;
      sound.click(0, 1.3);
      state = { ...state, board: { ...b, picked: b.picked === index ? -1 : index } };
      pilot.draw();
    }
  }

  function displayBoard(board: Board) {
    const n = board.gold.length;
    if (tokens.childElementCount !== n) {
      tokens.replaceChildren();
      tokens.style.setProperty("--columns", String(n));
      tokens.dataset.size = String(n);
      for (let i = 0; i < n; i++) {
        const button = document.createElement("button");
        button.dataset.column = String(i);
        button.append(label("span", String(board.blue[i]!)), label("b", ""));
        button.onclick = () => token(i);
        tokens.append(button);
      }
    }
    const tip = !hint.hidden && hintMove(board);
    tokens.querySelectorAll("button").forEach((button, i) => {
      text(button.querySelector("b")!, String(board.gold[i]));
      const name = "Column " + (i + 1) + ", " + board.blue[i] + " blue, " + board.gold[i] + " gold";
      button.title = name;
      button.setAttribute("aria-label", name);
      button.setAttribute("aria-pressed", String(board.picked === i));
      button.classList.toggle("guide", !!tip && (board.picked < 0 ? tip.from : tip.to) === i);
      button.disabled = state.won || (!board.gold[i] && board.picked < 0);
    });
    const nMoves = board.history.length;
    text(el("move-count"), nMoves === 1 ? "1 move" : nMoves + " moves");
    control("undo").disabled = !nMoves;
    control("restart").disabled = !nMoves && board.picked < 0;
  }

  function revealHint() {
    const [, , instructions, cue] = tasks[state.step]!;
    hint.hidden = !hint.hidden;
    if (!hint.hidden) {
      const tip = state.board && hintMove(state.board);
      const target = targetFor(pilot.read());
      text(hint, target?.tip ?? instructions + (tip ? " Try column " + (tip.from + 1) + " → " + (tip.to + 1) + "." : ""));
      if (cue === "inspect-shortcut" && !pilot.read().instrument.inspecting) control(cue).click();
      else if (cue === "stage-control" && (el("adjustments").hidden || pilot.read().instrument.inspecting)) {
        flyout();
        control(cue).click();
      }
    }
    if (state.board) displayBoard(state.board);
    task.setAttribute("aria-expanded", String(!hint.hidden));
  }

  function record(f: FrameInput): Journey {
    const { step, board, atlas, progress } = state;
    if (step < 0 || atlas) return state;
    const won = achieved(f, step);
    if (won !== state.won) {
      state = { ...state, won };
      if (won) {
        state = { ...state, progress: progress | (1 << step) };
        pilot.preference(save, String(state.progress));
        sound.reward(step);
        hint.hidden = true;
      }
    }
    if (board !== lastBoard || won) {
      if (board) displayBoard(board);
      lastBoard = board;
    }
    return state;
  }

  function refresh(input: FrameInput) {
    const { step, board, won } = state;
    control("journey").disabled = input.app.userTables.status === "reading";
    if (lastCue) el(lastCue)?.classList.remove("cue");
    lastCue = "";
    root.toggleAttribute("data-playing", step >= 0);
    root.toggleAttribute("data-puzzle", !!board);
    el("mission").hidden = step < 0;
    el("puzzle").hidden = !board;
    text(el("journey").querySelector("span")!, step < 0 ? "Journey" : "Atlas");
    if (step < 0) return;
    const [challenge, success, , cue] = tasks[step]!;
    const target = targetFor(input);
    const message = won ? target ? "Target found" : success : board && board.picked >= 0 ? "Choose a destination" : target?.name ?? challenge;
    const part = Math.floor(step / 4);
    const final = step === 15;
    const nextChapter = won && !final && (step % 4 === 3 || !!state.challenge);
    const [hook,description] = chapters[part]!;
    text(el("hook"), "0" + (part + 1) + " / 04");
    chapter.setAttribute("aria-label", "Chapter " + (part + 1) + " of 4. " + hook);
    text(purpose, hook + ". " + description);
    const next = final ? "Return to the atlas" : nextChapter ? "Next chapter" : "Next task";
    task.classList.toggle("won", won);
    task.setAttribute("aria-label", message + (won ? ". " + next : ". Show hint"));
    if (!won) task.setAttribute("aria-expanded", String(!hint.hidden));
    else task.removeAttribute("aria-expanded");
    task.title = won ? next : "Hint";
    text(el("task-copy"), nextChapter ? message + " · Next chapter" : message);
    if (state.challenge) stars(task.querySelector("i")!, (1 << (part + Number(won))) - 1, part);
    else stars(task.querySelector("i")!, progressIn(state.progress, part), step % 4);
    if (!won) {
      lastCue = cue;
      el(cue).classList.add("cue");
    }
  }

  chapter.onclick = () => showPurpose(!!purpose.hidden);
  document.addEventListener("pointerdown", event => {
    if (!purpose.hidden && !event.composedPath().includes(el("mission"))) showPurpose(false);
  });
  control("finish-proof").onclick = () => {
    close();
    control("open-proof").click();
  };
  control("journey").onclick = () => open();
  control("close-atlas").onclick = close;
  atlas.oncancel = (e) => { e.preventDefault(); close(); };
  control("free").onclick = exit;
  control("begin").onclick = () => {
    if (state.step >= 0 && !state.won) { close(); return; }
    if (!advancing && state.progress === completion && pilot.read().observations) {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      depart(0, challenge(seed));
    } else depart(suggested);
  };
  control("undo").onclick = () => { if (state.board) { sound.click(); check(undo(state.board)); } };
  control("restart").onclick = () => { if (state.board) { sound.shift(); check(state.challenge?.board ?? puzzle(state.step - 13)); } };
  task.onclick = () => {
    showPurpose(false);
    sound.click();
    if (!state.won) { revealHint(); return; }
    if (state.challenge && state.step < 15) {
      sound.travel();
      start(state.step === 8 ? 15 : state.step + 4, state.challenge);
    } else if (state.step === 15) open();
    else if (state.step % 4 === 3) {
      const next = state.step + 1;
      if (pilot.read().instrument.reduced) start(next);
      else {
        open(next);
        advancing = true;
        highlight(next / 4);
        text(el("begin").querySelector("span")!, "Next chapter");
        flight = window.setTimeout(() => depart(next), 1150);
      }
    } else start(state.step + 1);
  };
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !purpose.hidden) showPurpose(false);
    if (event.key === "Escape" && !hint.hidden) {
      hint.hidden = true;
      task.setAttribute("aria-expanded", "false");
      if (state.board) displayBoard(state.board);
    }
  });
  return { get state() { return state; }, exit, record, refresh, token, begin: () => start(0) };
}
