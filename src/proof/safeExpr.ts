/**
 * Restricted evaluator for the n8n subset Mend replays (#203): paths, ?., ternary, comparisons, &&, ||, ??,
 * arithmetic, literals, allowlisted helpers. No vm, eval or Function; own properties only; prototype names
 * rejected; capped length, nesting and steps. */
type Node = { t: "lit"; v: unknown } | { t: "id"; name: string } | { t: "chain"; e: Node }
  | { t: "mem"; obj: Node; key: Node; opt: boolean } | { t: "call"; callee: Node; args: Node[]; opt: boolean }
  | { t: "un"; op: string; e: Node } | { t: "bin"; op: string; l: Node; r: Node } | { t: "if"; c: Node; a: Node; b: Node };

const [MAX_LENGTH, MAX_DEPTH, MAX_STEPS] = [4096, 64, 2_000];
/** Largest string or array the evaluator may build (#556): padStart, join and + can't blow up memory. */
export const MAX_VALUE = 1_000_000;
const BANNED = new Set(["__proto__", "constructor", "prototype", "__defineGetter__", "__lookupGetter__"]);
const HELPERS: Record<string, (v: unknown) => unknown> = { String, Number, Boolean, parseFloat: (v) => parseFloat(String(v)) };
const METHODS = new Set(["toString", "toUpperCase", "toLowerCase", "trim", "includes", "startsWith",
  "endsWith", "slice", "split", "join", "indexOf", "toFixed", "padStart"]);
const PREC: Record<string, number> = { "??": 1, "||": 1, "&&": 2, "===": 3, "!==": 3, "==": 3, "!=": 3,
  "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const SHORT = Symbol("short");
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|([A-Za-z_$][\w$]*)|(\?\.(?!\d)|===|!==|==|!=|<=|>=|&&|\|\||\?\?|[?:()[\].,!<>+\-*/%]))/y;

function tokenize(src: string): string[] {
  if (src.length > MAX_LENGTH) throw new SyntaxError("expression too long");
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  while (/\S/.test(src.slice(TOKEN.lastIndex))) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(src);
    if (!m) throw new SyntaxError(`Unexpected character at ${at}`);
    out.push(m[1] ?? m[2] ?? m[3] ?? m[4]!);
  }
  return out;
}

export function parse(src: string): Node {
  const toks = tokenize(src);
  let [i, depth] = [0, 0];
  const nest = (d: number) => { if ((depth += d) > MAX_DEPTH) throw new SyntaxError("expression nests too deeply"); };
  const peek = () => toks[i];
  const take = (want?: string) => {
    const tok = toks[i++];
    if (tok === undefined || (want !== undefined && tok !== want)) throw new SyntaxError(`Unexpected token ${tok ?? "end of input"}`);
    return tok;
  };
  const expr = (): Node => {
    nest(1);
    const c = binary(0);
    let out = c;
    if (peek() === "?") { take(); const a = expr(); take(":"); out = { t: "if", c, a, b: expr() }; }
    nest(-1);
    return out;
  };
  const binary = (min: number): Node => {
    let l = unary();
    for (let op = peek(); op !== undefined && (PREC[op] ?? 0) > min; op = peek()) l = { t: "bin", op: take(), l, r: binary(PREC[op]!) };
    return l;
  };
  const unary = (): Node => {
    const op = peek();
    if (op !== "!" && op !== "-" && op !== "+") return postfix(primary());
    take(); nest(1);
    const e: Node = { t: "un", op, e: unary() };
    nest(-1);
    return e;
  };
  const name = (): Node => {
    const tok = take();
    if (!/^[A-Za-z_$]/.test(tok) || BANNED.has(tok)) throw new SyntaxError(`access to '${tok}' is not allowed`);
    return { t: "lit", v: tok };
  };
  const postfix = (start: Node): Node => {
    let [e, chained] = [start, false];
    for (;;) {
      const tok = peek();
      const opt = tok === "?.";
      if (opt) { take(); chained = true; }
      if (peek() === "[") { take(); const key = expr(); take("]"); e = { t: "mem", obj: e, key, opt }; }
      else if (peek() === "(") { take(); e = { t: "call", callee: e, args: args(), opt }; }
      else if (opt) e = { t: "mem", obj: e, key: name(), opt };
      else if (tok === ".") { take(); e = { t: "mem", obj: e, key: name(), opt }; }
      else return chained ? { t: "chain", e } : e;
    }
  };
  const args = (): Node[] => {
    const list: Node[] = [];
    for (; peek() !== ")"; peek() !== ")" && take(",")) list.push(expr());
    take(")"); return list;
  };
  const primary = (): Node => {
    const tok = take();
    if (tok === "(") { const e = expr(); take(")"); return e; }
    if (/^\d/.test(tok)) return { t: "lit", v: Number(tok) };
    if (tok[0] === "'" || tok[0] === '"') return { t: "lit", v: tok.slice(1, -1).replace(/\\(.)/g, (_, c: string) => ({ n: "\n", t: "\t" })[c as "n"] ?? c) };
    const words: Record<string, unknown> = { null: null, undefined, true: true, false: false };
    if (tok in words) return { t: "lit", v: words[tok] };
    if (/^[A-Za-z_$]/.test(tok)) return { t: "id", name: tok };
    throw new SyntaxError(`Unexpected token ${tok}`);
  };
  const root = expr();
  if (i < toks.length) throw new SyntaxError(`Unexpected token ${toks[i]}`);
  return root;
}

function key(v: unknown): string {
  const k = typeof v === "number" ? String(v) : v;
  if (typeof k !== "string") throw new TypeError("property keys must be strings or numbers");
  if (BANNED.has(k)) throw new TypeError(`access to '${k}' is not allowed`);
  return k;
}

export function evaluate(root: Node, scope: Record<string, unknown>): unknown {
  let steps = 0;
  const ev = (n: Node): unknown => {
    if (++steps > MAX_STEPS) throw new RangeError("expression step limit exceeded");
    switch (n.t) {
      case "lit": return n.v;
      case "id": if (Object.hasOwn(scope, n.name)) return scope[n.name];
        throw new ReferenceError(`${n.name} is not defined`);
      case "chain": { const v = ev(n.e); return v === SHORT ? undefined : v; }
      case "mem": {
        const obj = ev(n.obj);
        if (obj === SHORT || (n.opt && obj == null)) return SHORT;
        const k = key(ev(n.key));
        if (obj == null) throw new TypeError(`Cannot read properties of ${obj} (reading '${k}')`);
        const v = Object.hasOwn(Object(obj), k) ? (obj as Record<string, unknown>)[k] : undefined;
        if (typeof v === "function") throw new TypeError(`'${k}' is not readable`);
        return v;
      }
      case "call": return call(n);
      case "un": { const v = ev(n.e); return n.op === "!" ? !v : n.op === "-" ? -(v as number) : +(v as number); }
      case "if": return ev(n.c) ? ev(n.a) : ev(n.b);
      case "bin": return bin(n.op, ev(n.l), () => ev(n.r));
    }
  };
  const call = (n: Extract<Node, { t: "call" }>): unknown => {
    const args = () => n.args.map(ev);
    if (n.callee.t === "id" && Object.hasOwn(HELPERS, n.callee.name)) return HELPERS[n.callee.name]!(args()[0]);
    if (n.callee.t !== "mem") { ev(n.callee); throw new TypeError("only helpers and string or array methods can be called"); }
    const recv = ev(n.callee.obj);
    if (recv === SHORT || (n.callee.opt && recv == null)) return SHORT;
    const m = key(ev(n.callee.key));
    if (!METHODS.has(m) || !(typeof recv === "string" || typeof recv === "number" || Array.isArray(recv))) throw new TypeError(`${m} is not a function`);
    const a = args();
    if (m === "padStart" && Number(a[0]) > MAX_VALUE) throw new RangeError("value too large");
    if (m === "join" && Array.isArray(recv) && recv.length * (a[0] === undefined ? 1 : String(a[0]).length) > MAX_VALUE) throw new RangeError("value too large");
    return bounded((recv as unknown as Record<string, (...a: unknown[]) => unknown>)[m]!(...a));
  };
  return ev({ t: "chain", e: root });
}

const OPS: Record<string, (a: never, b: never) => unknown> = {
  "===": (a, b) => a === b, "!==": (a, b) => a !== b, "==": (a, b) => a == b, "!=": (a, b) => a != b,
  "<": (a, b) => a < b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, ">=": (a, b) => a >= b,
  "+": (a: string, b: string) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "%": (a, b) => a % b,
};

function bin(op: string, l: unknown, r: () => unknown): unknown {
  return op === "&&" ? l && r() : op === "||" ? l || r() : op === "??" ? l ?? r() : bounded(OPS[op]!(l as never, r() as never));
}

function bounded<T>(v: T): T {
  if ((typeof v === "string" || Array.isArray(v)) && v.length > MAX_VALUE) throw new RangeError("value too large");
  return v;
}
