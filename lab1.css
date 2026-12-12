(() => {
  "use strict";
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const fmt = n => (Number.isInteger(n) ? String(n) : String(+n.toFixed(6)));
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const EPS = 1e-9;

  // Builds the function table for degrees ("deg") or radians ("rad").
  function makeFN(mode) {
    const deg = mode !== "rad";
    const toR = x => (deg ? (x * Math.PI) / 180 : x);
    const fromR = x => (deg ? (x * 180) / Math.PI : x);
    const undef = () => { throw new Error("undefined"); };
    const inRange = x => { if (x < -1 || x > 1) throw new Error("Inverse sin/cos only accept values from -1 to 1."); return x; };
    const sin = x => Math.sin(toR(x));
    const cos = x => Math.cos(toR(x));
    const tan = x => (Math.abs(cos(x)) < EPS ? undef() : Math.tan(toR(x)));
    const cot = x => (Math.abs(sin(x)) < EPS ? undef() : cos(x) / sin(x));
    const sec = x => (Math.abs(cos(x)) < EPS ? undef() : 1 / cos(x));
    const cosec = x => (Math.abs(sin(x)) < EPS ? undef() : 1 / sin(x));
    return {
      sqrt: Math.sqrt, sin, cos, tan, cot, sec, cosec, csc: cosec,
      asin: x => fromR(Math.asin(inRange(x))), acos: x => fromR(Math.acos(inRange(x))), atan: x => fromR(Math.atan(x)),
      log: Math.log10, ln: Math.log, abs: Math.abs
    };
  }

  // Add any missing closing brackets, so cos(60 works like cos(60)
  function closeBrackets(s) {
    const open = (s.match(/\(/g) || []).length;
    const close = (s.match(/\)/g) || []).length;
    return s + ")".repeat(Math.max(0, open - close));
  }

  function calc(expr, mode = "deg") {
    const FN = makeFN(mode);
    const s = closeBrackets(String(expr).toLowerCase().replace(/\s+/g, "").replace(/×/g, "*").replace(/÷/g, "/"));
    if (!s || !/^[0-9a-z+\-*/().^]*$/.test(s)) throw new Error("Use numbers, + - * / ^ ( ) and the listed functions only.");
    const ids = s.match(/[a-z]+/g) || [];
    if (ids.some(t => !own(FN, t) && t !== "pi" && t !== "e")) throw new Error("Unknown word in the expression.");
    let r;
    try {
      r = Function(...Object.keys(FN), "pi", "e", `"use strict";return (${s.replace(/\^/g, "**")});`)(...Object.values(FN), Math.PI, Math.E);
    } catch (e) {
      if (e && (e.message === "undefined" || /^Inverse/.test(e.message))) throw new Error(e.message === "undefined" ? "Undefined: this angle has no value for that function." : e.message);
      throw new Error("Please check your brackets and operators.");
    }
    if (typeof r !== "number" || !isFinite(r)) throw new Error("That does not give a number.");
    if (Math.abs(r) < 1e-12) r = 0;
    return fmt(r);
  }

  function fraction(a, b, op, c, d) {
    if (![a, b, c, d].every(Number.isInteger)) throw new Error("Please use whole numbers.");
    if (!b || !d) throw new Error("A denominator cannot be 0.");
    let n, m;
    const steps = [];
    if (op === "+" || op === "-") {
      m = b * d; n = a * d + (op === "+" ? 1 : -1) * c * b;
      steps.push(`Common denominator: ${b} × ${d} = ${m}`, `Numerator: ${a}×${d} ${op} ${c}×${b} = ${n}`);
    } else if (op === "*") {
      n = a * c; m = b * d; steps.push(`Multiply tops and bottoms: ${n}/${m}`);
    } else {
      if (!c) throw new Error("You cannot divide by zero.");
      n = a * d; m = b * c; steps.push(`Flip the second fraction and multiply: ${n}/${m}`);
    }
    if (m < 0) { n = -n; m = -m; }
    const g = gcd(n, m) || 1;
    n /= g; m /= g;
    steps.push(`Simplify by ${g}: ${n}/${m}`);
    let answer = m === 1 ? String(n) : `${n}/${m}`;
    if (m !== 1 && Math.abs(n) > m) answer += ` = ${Math.trunc(n / m)} ${Math.abs(n) % m}/${m}`;
    return { answer, steps };
  }

  function percent(mode, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Please enter both numbers.");
    if (mode === "of") return `${fmt(x)}% of ${fmt(y)} = ${fmt((x / 100) * y)}`;
    if (!y && mode === "what") throw new Error("The second number cannot be 0.");
    if (mode === "what") return `${fmt(x)} is ${fmt((x / y) * 100)}% of ${fmt(y)}`;
    if (!x) throw new Error("The starting value cannot be 0.");
    const ch = ((y - x) / x) * 100;
    return `${ch >= 0 ? "Increase" : "Decrease"} of ${fmt(Math.abs(ch))}% from ${fmt(x)} to ${fmt(y)}`;
  }

  const UNITS = {
    Length: { mm: 0.001, cm: 0.01, m: 1, km: 1000 },
    Mass: { g: 0.001, kg: 1, tonne: 1000 },
    Capacity: { ml: 0.001, litre: 1 },
    Time: { second: 1, minute: 60, hour: 3600, day: 86400 }
  };
  function convert(v, cat, from, to) {
    if (!Number.isFinite(v)) throw new Error("Please enter a number.");
    const u = UNITS[cat];
    return `${fmt(v)} ${from} = ${fmt((v * u[from]) / u[to])} ${to}`;
  }

  function linear(a, b, c) {
    if (![a, b, c].every(Number.isFinite)) throw new Error("Please fill in a, b and c.");
    if (!a) throw new Error("For a linear equation, a cannot be 0.");
    return [`${fmt(a)}x + ${fmt(b)} = ${fmt(c)}`, `Subtract ${fmt(b)}: ${fmt(a)}x = ${fmt(c - b)}`, `Divide by ${fmt(a)}: x = ${fmt((c - b) / a)}`];
  }

  function quadratic(a, b, c) {
    if (![a, b, c].every(Number.isFinite)) throw new Error("Please fill in a, b and c.");
    if (!a) throw new Error("For a quadratic equation, a cannot be 0.");
    const D = b * b - 4 * a * c;
    const steps = [`Discriminant: b² − 4ac = ${fmt(b)}² − 4×${fmt(a)}×${fmt(c)} = ${fmt(D)}`];
    if (D < 0) steps.push("The discriminant is negative, so there are no real solutions.");
    else if (D === 0) steps.push(`One repeated solution: x = −b/2a = ${fmt(-b / (2 * a))}`);
    else steps.push(`Two solutions: x = ${fmt((-b + Math.sqrt(D)) / (2 * a))} or x = ${fmt((-b - Math.sqrt(D)) / (2 * a))}`);
    return steps;
  }

  if (typeof module !== "undefined") module.exports = { calc, fraction, percent, convert, linear, quadratic, UNITS };
  if (typeof document === "undefined") return;

  document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);
    if (!$("calcGo")) return;
    const num = id => ($(id).value.trim() === "" ? NaN : Number($(id).value));
    const run = (outId, fn) => {
      const out = $(outId);
      try { const r = fn(); out.textContent = Array.isArray(r) ? r.join("\n") : r; out.style.color = ""; }
      catch (e) { out.textContent = e.message; out.style.color = "#ff9999"; }
    };
    let angleMode = "deg";
    $("angleToggle").addEventListener("click", () => {
      angleMode = angleMode === "deg" ? "rad" : "deg";
      $("angleToggle").textContent = angleMode.toUpperCase();
      $("angleToggle").setAttribute("aria-pressed", String(angleMode === "rad"));
      showLiveAfterToggle();
    });
    function showLiveAfterToggle() { $("calcIn").dispatchEvent(new Event("input")); }
    // Live answer while typing; the final answer is shown on "=" in the display box
    const out = $("calcOut");
    const showLive = () => {
      const raw = $("calcIn").value;
      out.className = "calc-result";
      if (!raw.trim()) { out.textContent = ""; return; }
      try { out.textContent = calc(raw, angleMode); out.classList.add("preview"); }
      catch (_) { out.textContent = ""; }
    };
    const showFinal = () => {
      const raw = $("calcIn").value;
      if (!raw.trim()) { out.textContent = ""; out.className = "calc-result"; return; }
      try { out.textContent = calc(raw, angleMode); out.className = "calc-result final"; }
      catch (e) { out.textContent = e.message; out.className = "calc-result error"; }
    };
    $("calcGo").addEventListener("click", showFinal);
    $("calcIn").addEventListener("input", showLive);
    $("calcIn").setAttribute("inputmode", "none");
    $("keypad").addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b || b.id === "calcGo") return;
      const inp = $("calcIn");
      if (b.dataset.act === "clear") inp.value = "";
      else if (b.dataset.act === "back") inp.value = inp.value.slice(0, -1);
      else if (b.dataset.ins !== undefined) inp.value += b.dataset.ins;
      inp.dispatchEvent(new Event("input"));
      inp.focus({ preventScroll: true });
    });
    $("calcIn").addEventListener("keydown", e => { if (e.key === "Enter") $("calcGo").click(); });
    $("fracGo").addEventListener("click", () => run("fracOut", () => {
      const r = fraction(num("fa"), num("fb"), $("fop").value, num("fc"), num("fd"));
      return [...r.steps, `Answer: ${r.answer}`];
    }));
    $("pctGo").addEventListener("click", () => run("pctOut", () => percent($("pctMode").value, num("pa"), num("pb"))));
    $("ucCat").innerHTML = Object.keys(UNITS).map(c => `<option>${c}</option>`).join("");
    const fillUnits = () => {
      const opts = Object.keys(UNITS[$("ucCat").value]).map(u => `<option>${u}</option>`).join("");
      $("ucFrom").innerHTML = opts; $("ucTo").innerHTML = opts;
      $("ucTo").selectedIndex = 1;
    };
    const doConvert = () => { if ($("ucVal").value !== "") run("ucOut", () => convert(num("ucVal"), $("ucCat").value, $("ucFrom").value, $("ucTo").value)); };
    $("ucCat").addEventListener("change", () => { fillUnits(); doConvert(); });
    ["ucVal", "ucFrom", "ucTo"].forEach(id => $(id).addEventListener("input", doConvert));
    fillUnits();
    $("eqGo").addEventListener("click", () => run("eqOut", () => ($("eqMode").value === "linear" ? linear : quadratic)(num("ea"), num("eb"), num("ec"))));
  });
})();
    
