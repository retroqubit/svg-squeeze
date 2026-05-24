/**
 * The passes.
 *
 * Each pass takes the parsed document, changes it, and reports what it did, so
 * the UI can show a list of what was removed rather than a single number. That
 * list is the point: an optimiser that only reports "42% smaller" gives you no
 * way to tell a stripped comment from a stripped `<title>`, and one of those is
 * an accessibility regression.
 *
 * Nothing here rewrites geometry beyond rounding. Merging paths and converting
 * shapes to paths saves more bytes and is where optimisers start drawing
 * subtly different pictures.
 *
 * The one rule every pass obeys: if removing something could change what the
 * file renders — an inherited attribute with an ancestor that sets it, a
 * `<title>` a screen reader will read out — it stays.
 */
(function (global) {
  'use strict';

  const EDITOR_NAMESPACES = ['inkscape', 'sodipodi', 'sketch', 'figma', 'illustrator', 'adobe'];
  const EDITOR_ELEMENTS = ['metadata', 'sodipodi:namedview', 'inkscape:path-effect'];

  function walk(node, visit) {
    const children = [...node.children];
    for (const child of children) walk(child, visit);
    visit(node);
  }

  function stripComments(svg) {
    let removed = 0;
    const iterator = document.createTreeWalker(svg, NodeFilter.SHOW_COMMENT);
    const doomed = [];
    while (iterator.nextNode()) doomed.push(iterator.currentNode);
    for (const node of doomed) { node.remove(); removed++; }
    return removed && { label: 'comments removed', count: removed };
  }

  function stripEditorCruft(svg) {
    let removed = 0;

    for (const selector of EDITOR_ELEMENTS) {
      for (const el of [...svg.querySelectorAll(selector)]) { el.remove(); removed++; }
    }

    walk(svg, (el) => {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        const namespaced = EDITOR_NAMESPACES.some((ns) => name.startsWith(ns + ':') || name === 'xmlns:' + ns);
        if (namespaced || name === 'data-name') { el.removeAttribute(attr.name); removed++; }
      }
    });

    return removed && { label: 'editor attributes and metadata removed', count: removed };
  }

  function stripEmpty(svg) {
    let removed = 0;
    let again = true;

    // Removing an empty group can empty its parent, so keep going until a full
    // pass changes nothing.
    while (again) {
      again = false;
      walk(svg, (el) => {
        if (el === svg) return;
        const container = el.tagName === 'g' || el.tagName === 'defs';
        if (container && !el.children.length && !el.textContent.trim()) {
          el.remove();
          removed++;
          again = true;
        }
      });
    }

    return removed && { label: 'empty groups removed', count: removed };
  }

  function roundPaths(svg, precision) {
    let saved = 0;
    let count = 0;

    for (const path of svg.querySelectorAll('path')) {
      const before = path.getAttribute('d') || '';
      if (!before) continue;
      const after = global.PathData.optimise(before, precision);
      if (after.length < before.length) {
        path.setAttribute('d', after);
        saved += before.length - after.length;
        count++;
      }
    }

    return count && { label: `path data rounded to ${precision}dp`, count, saved };
  }

  function roundNumericAttributes(svg, precision) {
    const NUMERIC = ['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry',
                     'x1', 'y1', 'x2', 'y2', 'stroke-width', 'offset'];
    const factor = Math.pow(10, precision);
    let count = 0;

    walk(svg, (el) => {
      for (const name of NUMERIC) {
        const raw = el.getAttribute(name);
        if (raw === null || !/^-?[\d.]+$/.test(raw)) continue;
        const rounded = String(Math.round(parseFloat(raw) * factor) / factor);
        if (rounded !== raw) { el.setAttribute(name, rounded); count++; }
      }
    });

    return count && { label: 'attribute numbers rounded', count };
  }

  /**
   * Attributes whose value here is also the CSS initial value, so setting them
   * explicitly changes nothing.
   */
  const DEFAULTS = {
    'fill-opacity': '1',
    'stroke-opacity': '1',
    opacity: '1',
    'stroke-linecap': 'butt',
    'stroke-linejoin': 'miter',
    'stroke-miterlimit': '4',
    'stroke-dasharray': 'none',
    'stroke-dashoffset': '0',
    'fill-rule': 'nonzero',
    'clip-rule': 'nonzero',
    'font-style': 'normal',
    'font-weight': 'normal',
    version: '1.1',
  };

  /** These are inherited, so an ancestor's value can make removal unsafe. */
  const INHERITED = ['fill-opacity', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
                     'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset',
                     'fill-rule', 'clip-rule', 'font-style', 'font-weight'];

  function ancestorSets(el, name) {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (parent.hasAttribute(name)) return true;
    }
    return false;
  }

  function stripDefaults(svg) {
    let removed = 0;

    walk(svg, (el) => {
      for (const [name, initial] of Object.entries(DEFAULTS)) {
        if (el.getAttribute(name) !== initial) continue;

        // `opacity` is not inherited but it does compose: a group at 0.5 and a
        // child at 1 is not the same as the child inheriting anything. It is
        // only the inherited properties that need the ancestor check.
        if (INHERITED.indexOf(name) !== -1 && ancestorSets(el, name)) continue;

        el.removeAttribute(name);
        removed++;
      }
    });

    return removed && { label: 'attributes already at their default removed', count: removed };
  }

  function collapseWhitespace(text) {
    return text.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  }

  /**
   * @param {string} source the SVG file as text
   * @param {{ precision?: number, keepTitle?: boolean }} options
   */
  function run(source, { precision = 2, keepTitle = true } = {}) {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    const error = doc.querySelector('parsererror');
    if (error) return { ok: false, error: error.textContent.trim().split('\n')[0] };

    const svg = doc.documentElement;
    const report = [];

    const push = (result) => { if (result) report.push(result); };

    push(stripComments(svg));
    push(stripEditorCruft(svg));

    if (!keepTitle) {
      let removed = 0;
      for (const el of [...svg.querySelectorAll('title, desc')]) { el.remove(); removed++; }
      push(removed && { label: 'title and desc removed', count: removed });
    }

    push(stripEmpty(svg));
    push(stripDefaults(svg));
    push(roundPaths(svg, precision));
    push(roundNumericAttributes(svg, precision));

    const output = collapseWhitespace(new XMLSerializer().serializeToString(svg));

    return {
      ok: true,
      output,
      report,
      before: source.length,
      after: output.length,
      hasTitle: !!svg.querySelector('title'),
    };
  }

  global.Optimise = { run, collapseWhitespace };
})(window);
