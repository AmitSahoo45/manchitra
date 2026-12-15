import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchScene } from "./FooterSky";

type Report = (entries: unknown[]) => void;

/** A stand-in for the browser's observers: the test says when each one reports. */
class FakeObserver {
  static made: FakeObserver[] = [];
  watching = false;
  constructor(
    readonly kind: "io" | "ro",
    private readonly cb: Report,
  ) {
    FakeObserver.made.push(this);
  }
  observe() {
    this.watching = true;
  }
  disconnect() {
    this.watching = false;
  }
  report(near = true) {
    if (this.watching) this.cb(this.kind === "io" ? [{ isIntersecting: near }] : [{}]);
  }
}
class FakeIO extends FakeObserver {
  constructor(cb: Report) {
    super("io", cb);
  }
}
class FakeRO extends FakeObserver {
  constructor(cb: Report) {
    super("ro", cb);
  }
}

const latest = (kind: "io" | "ro") => [...FakeObserver.made].reverse().find((o) => o.kind === kind);
/** The window's report that the scene is near (or not), and the resize observer's report. */
const near = (yes = true) => latest("io")?.report(yes);
const resized = () => latest("ro")?.report();

describe("the footer scene's watcher", () => {
  let el: { clientWidth: number; clientHeight: number };
  let draws: number;
  let stop: () => void;

  beforeEach(() => {
    FakeObserver.made = [];
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", FakeIO);
    vi.stubGlobal("ResizeObserver", FakeRO);
    el = { clientWidth: 360, clientHeight: 281 };
    draws = 0;
    stop = watchScene(el as unknown as Element, () => draws++);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("draws once when the scene first comes near the window", () => {
    near();
    resized(); // the first report, which browsers send as soon as observing starts
    vi.runAllTimers();
    expect(draws).toBe(1);
  });

  it("draws again once a resize settles, and not while the scene is far off", () => {
    near();
    resized();
    vi.runAllTimers();
    el.clientWidth = 390;
    resized();
    resized();
    resized();
    vi.runAllTimers();
    expect(draws).toBe(2);
    near(false);
    el.clientWidth = 1024;
    resized();
    vi.runAllTimers();
    expect(draws).toBe(2);
    near(true);
    expect(draws).toBe(3);
  });

  it("stops watching when the footer goes", () => {
    near();
    stop();
    el.clientWidth = 390;
    resized();
    near();
    vi.runAllTimers();
    expect(draws).toBe(1);
    expect(FakeObserver.made.every((o) => !o.watching)).toBe(true);
  });
});
