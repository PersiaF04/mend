/**
 * The 3-minute stage storyline. One keypress per beat; each beat calls a lane's export.
 * A beat reports whether it ran live or replayed a recording, for the pre-show checklist.
 */
export interface BeatResult { line: string; live: boolean }
export interface Beat { key: string; title: string; run(): Promise<BeatResult> }

/** What the storyline needs from the other lanes. `stubLanes` fills whatever isn't on main yet. */
export interface DemoLanes {
  ship(): Promise<BeatResult>; // the judge's "Ship the Stripe change" (lane 6 phone page)
  flag(): Promise<BeatResult>; // blast radius: 7 workflows, 3 clients, 3 platforms (lane 8 impact)
  match(): Promise<BeatResult>; // $rankFusion over fix memory (lane 2)
  proveNaive(): Promise<BeatResult>; // the rename: 41/50, red on one-off invoices (lane 4)
  proveStructural(): Promise<BeatResult>; // read invoice.parent after checking its type: 50/50 (lane 4)
  approve(): Promise<BeatResult>; // Slack Approve, in-app backup (lane 5)
  secondBreak(): Promise<BeatResult>; // the flywheel: a similar break matched from memory (lane 2)
}

export function storyline(l: DemoLanes): Beat[] {
  return [
    { key: "ship", title: "Ship the Stripe change", run: () => l.ship() },
    { key: "flag", title: "Mend flags every affected workflow, before any fails", run: () => l.flag() },
    { key: "match", title: "It matches past breaks in memory", run: () => l.match() },
    { key: "naive", title: "The obvious fix: a field rename", run: () => l.proveNaive() },
    { key: "structural", title: "The real fix, proven on recorded runs", run: () => l.proveStructural() },
    { key: "approve", title: "A person approves", run: () => l.approve() },
    { key: "second", title: "The second time is instant", run: () => l.secondBreak() },
  ];
}

const replayed = (line: string) => async (): Promise<BeatResult> => ({ line, live: false });

/** Recorded outcomes, used for any lane not on main yet (and for --offline). */
export const stubLanes: DemoLanes = {
  ship: replayed("Stripe 2025-03-31.basil shipped: invoice.subscription removed"),
  flag: replayed("7 workflows flagged across 3 clients on n8n, Make and Zapier"),
  match: replayed("Matches 2 past breaks in 2 other workflows (lexical #1 · semantic #2 → fused #1)"),
  proveNaive: replayed("Rename to invoice.parent.subscription_details.subscription: 41/50 passed, red on 9 one-off invoices"),
  proveStructural: replayed("Check invoice.parent.type first, route one-offs to a sale: 50/50 passed, green"),
  approve: replayed("Approved in Slack by Persia; patch applied to n8n"),
  secondBreak: replayed("Second break matched from memory: first fix 90 s, this one 4 s"),
};

export interface Io { waitKey(): Promise<string>; print(s: string): void }

/** Plays the beats, one per keypress. `q` stops early. Returns what each beat reported. */
export async function play(beats: Beat[], io: Io): Promise<BeatResult[]> {
  const out: BeatResult[] = [];
  for (const [i, beat] of beats.entries()) {
    io.print(`\n[${i + 1}/${beats.length}] ${beat.title}  (any key)`);
    if ((await io.waitKey()) === "q") break;
    const t = Date.now();
    let r: BeatResult;
    try {
      r = await beat.run();
    } catch (err) {
      r = { line: `failed: ${(err as Error).message}`, live: false };
    }
    out.push(r);
    io.print(`  ${r.live ? "LIVE" : "REPLAY"}  ${r.line}  (${Date.now() - t} ms)`);
  }
  return out;
}
