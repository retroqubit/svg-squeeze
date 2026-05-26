/**
 * Path data, parsed properly.
 *
 * The `d` attribute is where the bytes are, and it is also the one place a
 * careless optimiser silently draws the wrong shape. Three details do most of
 * the damage:
 *
 *   - Commands repeat implicitly. `M0 0 10 10 20 20` is a move followed by two
 *     line-tos, and `m` repeats as `l`, not as `m`.
 *   - Arc flags are single characters and may be packed against their
 *     neighbours: `a5 5 0 015 5` is `0 1 5 5`, not `0 15 5`.
 *   - Numbers do not need separators when the sign or the decimal point
 *     already ends the previous one: `1-2` is two numbers, and so is `.5.5`.
 *     They may also carry an exponent: `1e-7` is one number, not two.
 *
 * So this is a scanner rather than a regex, and the writer applies the same
 * rules in reverse to drop every separator that is not doing work.
 */
(function (global) {
  'use strict';

  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const isSpace = (ch) => ch === ' ' || ch === ',' || ch === '\t' || ch === '\n' || ch === '\r';

  function scanNumber(d, i) {
    const start = i;
    if (d[i] === '+' || d[i] === '-') i++;
    while (isDigit(d[i])) i++;
    if (d[i] === '.') { i++; while (isDigit(d[i])) i++; }

    // Exponents are legal in path data and drawing tools do emit them for very
    // small coordinates. Stopping at the `e` used to split one number into two
    // and shift every following argument along by one.
    if (d[i] === 'e' || d[i] === 'E') {
      let j = i + 1;
      if (d[j] === '+' || d[j] === '-') j++;
      if (isDigit(d[j])) {
        while (isDigit(d[j])) j++;
        i = j;
      }
    }

    return { value: parseFloat(d.slice(start, i)), next: i };
  }

  /** @returns {Array<{ command: string, args: number[] }>} */
  function parse(d) {
    const out = [];
    let i = 0;
    let command = null;

    while (i < d.length) {
      const ch = d[i];

      if (isSpace(ch)) { i++; continue; }

      if (/[a-zA-Z]/.test(ch)) {
        command = ch;
        i++;
        if (ARGS[ch.toLowerCase()] === 0) out.push({ command: ch, args: [] });
        continue;
      }

      if (!command) { i++; continue; }   // leading junk

      const count = ARGS[command.toLowerCase()];
      const args = [];

      for (let n = 0; n < count; n++) {
        while (isSpace(d[i])) i++;

        // Arc flags are exactly one character, and may be packed together.
        if (command.toLowerCase() === 'a' && (n === 3 || n === 4)) {
          args.push(Number(d[i]));
          i++;
          continue;
        }

        const scanned = scanNumber(d, i);
        if (Number.isNaN(scanned.value)) { i++; n--; continue; }
        args.push(scanned.value);
        i = scanned.next;
      }

      out.push({ command, args });

      // An implicit repeat of `m` is a line, not another move.
      if (command === 'm') command = 'l';
      else if (command === 'M') command = 'L';
    }

    return out;
  }

  function round(commands, precision) {
    const factor = Math.pow(10, precision);
    return commands.map(({ command, args }) => ({
      command,
      args: args.map((n, i) => {
        if (command.toLowerCase() === 'a' && (i === 3 || i === 4)) return n;
        return Math.round(n * factor) / factor;
      }),
    }));
  }

  /** The shortest legal spelling of a number in path data. */
  function num(n) {
    let s = String(n);
    if (s.startsWith('0.')) s = s.slice(1);
    else if (s.startsWith('-0.')) s = '-' + s.slice(2);
    return s;
  }

  function stringify(commands) {
    let out = '';

    for (const { command, args } of commands) {
      out += command;
      let previous = '';

      args.forEach((n, i) => {
        const text = num(n);
        if (i > 0) {
          const needsSeparator = !(text.startsWith('-') || (text.startsWith('.') && previous.indexOf('.') === -1));
          if (needsSeparator) out += ' ';
        }
        out += text;
        previous = text;
      });
    }

    return out;
  }

  /** Parse, round and rewrite in one step. */
  function optimise(d, precision) {
    return stringify(round(parse(d), precision));
  }

  global.PathData = { parse, round, stringify, optimise };
})(window);
