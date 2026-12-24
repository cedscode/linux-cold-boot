/** Integer arithmetic for $(( )), (( )) and ${x:off:len}. `env` = { get(name) -> string, set(name, number) }. */
export function arith(src, env) {
  const toks = src.match(/0[xX][0-9a-fA-F]+|\d+|[A-Za-z_]\w*|\*\*|<<=|>>=|<<|>>|<=|>=|==|!=|&&|\|\||\+\+|--|[-+*\/%&|^]=|[-+*\/%<>=!~&|^?:(),]|\S/g) ?? [];
  let i = 0;
  const bad = t => { throw new Error(`${src.trim()}: syntax error: operand expected (error token is "${t ?? ""}")`); };
  const num = s => { s = String(s ?? "").trim(); if (s === "") return 0; if (/^0[xX]/.test(s)) return parseInt(s, 16); if (/^0\d/.test(s)) return parseInt(s, 8); if (/^-?\d+$/.test(s)) return +s; return /^[A-Za-z_]\w*$/.test(s) ? num(env.get(s)) : bad(s); };
  const BIN = { "||": 3, "&&": 4, "|": 5, "^": 6, "&": 7, "==": 8, "!=": 8, "<": 9, "<=": 9, ">": 9, ">=": 9, "<<": 10, ">>": 10, "+": 11, "-": 11, "*": 12, "/": 12, "%": 12, "**": 13 };
  const op = (o, a, b) => {
    switch (o) {
      case "+": return a + b; case "-": return a - b; case "*": return a * b; case "**": return a ** b;
      case "/": case "%": if (b === 0) throw new Error(`${src.trim()}: division by 0 (error token is "${toks[toks.length - 1]}")`); return o === "/" ? Math.trunc(a / b) : a % b;
      case "|": return a | b; case "^": return a ^ b; case "&": return a & b; case "<<": return a << b; case ">>": return a >> b;
      case "==": return +(a === b); case "!=": return +(a !== b); case "<": return +(a < b); case "<=": return +(a <= b); case ">": return +(a > b); case ">=": return +(a >= b);
    }
  };
  function primary() {
    const t = toks[i++];
    if (t === undefined) bad();
    if (t === "(") { const e = expr(0); if (toks[i++] !== ")") bad(")"); return e; }
    if (t === "!") { const e = primary(); return { v: () => +!e.v() }; }
    if (t === "~") { const e = primary(); return { v: () => ~e.v() }; }
    if (t === "-") { const e = expr(13); return { v: () => -e.v() }; }
    if (t === "+") return primary();
    if (t === "++" || t === "--") { const e = primary(); return { v: () => { const x = num(env.get(e.name)) + (t === "++" ? 1 : -1); env.set(e.name, x); return x; } }; }
    if (/^\d/.test(t)) return { v: () => num(t) };
    if (/^[A-Za-z_]/.test(t)) {
      if (toks[i] === "++" || toks[i] === "--") { const d = toks[i++] === "++" ? 1 : -1; return { v: () => { const x = num(env.get(t)); env.set(t, x + d); return x; } }; }
      return { name: t, v: () => num(env.get(t)) };
    }
    return bad(t);
  }
  function expr(min) {
    let l = primary();
    for (;;) {
      const t = toks[i];
      if (t === undefined) return l;
      if (l.name && min <= 1 && (t === "=" || /^([-+*\/%&|^]|<<|>>)=$/.test(t)) && t !== "==") {
        i++; const name = l.name, r = expr(1);
        l = { v: () => { const x = t === "=" ? r.v() : op(t.slice(0, -1), num(env.get(name)), r.v()); env.set(name, x); return x; } }; continue;
      }
      if (t === "?" && min <= 2) { i++; const c = l, a = expr(0); if (toks[i++] !== ":") bad(":"); const b = expr(2); l = { v: () => c.v() ? a.v() : b.v() }; continue; }
      if (t === "," && min <= 0) { i++; const a = l, b = expr(1); l = { v: () => (a.v(), b.v()) }; continue; }
      const p = BIN[t];
      if (!p || p < min) return l;
      i++; const a = l, b = expr(t === "**" ? p : p + 1);
      l = t === "&&" ? { v: () => +(a.v() !== 0 && b.v() !== 0) } : t === "||" ? { v: () => +(a.v() !== 0 || b.v() !== 0) } : { v: () => op(t, a.v(), b.v()) };
    }
  }
  if (!toks.length) return 0;
  const e = expr(0);
  if (i < toks.length) bad(toks[i]);
  return e.v();
}
