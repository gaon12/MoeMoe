/**
 * A stand-in for HTMLImageElement in Node: setting `src` "loads" or "fails"
 * on the next microtask according to `outcomes`, or never settles.
 */
export type FakeOutcome = "load" | "error" | "hang";

export class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  crossOrigin: string | null = null;
  naturalWidth: number;
  naturalHeight: number;
  width = 0;
  height = 0;
  readonly requested: string[] = [];
  private currentSrc = "";
  private readonly outcomes: ReadonlyMap<string, FakeOutcome>;

  constructor(
    outcomes: ReadonlyMap<string, FakeOutcome>,
    size = { width: 1920, height: 1080 },
  ) {
    this.outcomes = outcomes;
    this.naturalWidth = size.width;
    this.naturalHeight = size.height;
  }

  get src(): string {
    return this.currentSrc;
  }

  set src(value: string) {
    this.currentSrc = value;
    if (!value) {
      return;
    }
    this.requested.push(value);
    const outcome = this.outcomes.get(value) ?? "load";
    queueMicrotask(() => {
      if (this.currentSrc !== value) {
        return;
      }
      if (outcome === "load") {
        this.onload?.();
      } else if (outcome === "error") {
        this.onerror?.();
      }
    });
  }
}

/**
 * Typed as the DOM element the production code expects. The fake implements
 * only what the preloader touches, so this is the one deliberate cast, kept
 * to test code.
 */
export function asImageElement(fake: FakeImage): HTMLImageElement {
  return fake as unknown as HTMLImageElement;
}
