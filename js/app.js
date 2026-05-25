(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const status = $('status');

  const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: a drawing program that means well -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     width="128" height="128" viewBox="0 0 128 128" version="1.1">
  <metadata id="metadata7">exported 2026-03-04</metadata>
  <title>Paper aeroplane</title>
  <defs id="defs2"/>
  <g id="layer1" inkscape:label="Layer 1" inkscape:groupmode="layer">
    <path id="plane"
          d="M 12.0000000 64.00000001 L 116.00000 12.000000 L 92.0000001 116.00000 L 64.00000 80.0000001 Z"
          fill="#6ea8fe" fill-opacity="1" stroke-linejoin="miter" fill-rule="nonzero"/>
    <path id="fold" d="M 12.00000 64.0000001 L 64.000000 80.00000 L 116.0000 12.00000001"
          fill="none" stroke="#1e2430" stroke-width="4.0000001" stroke-linecap="butt"/>
    <g id="empty-layer"/>
  </g>
</svg>`;

  let last = null;

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = 'status' + (kind ? ' ' + kind : '');
  }

  function bytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  function paint(container, markup) {
    // Injected as markup rather than an <img src="data:…"> so a broken result
    // shows up as a broken picture instead of a silently blank box.
    container.innerHTML = markup;
    const svg = container.querySelector('svg');
    if (svg) {
      svg.removeAttribute('width');
      svg.removeAttribute('height');
    }
  }

  function run() {
    const source = $('input').value.trim();
    $('precision-value').textContent = $('precision').value;

    if (!source) {
      $('output').value = '';
      $('report').innerHTML = '';
      $('savings').innerHTML = '';
      $('before-size').textContent = '';
      $('after-size').textContent = '';
      paint($('preview-before'), '');
      paint($('preview-after'), '');
      setStatus('Drop an SVG anywhere, or press Sample.');
      return;
    }

    const result = window.Optimise.run(source, {
      precision: Number($('precision').value),
      keepTitle: $('keep-title').checked,
    });

    if (!result.ok) {
      $('output').value = '';
      setStatus('Not valid SVG: ' + result.error, 'err');
      return;
    }

    last = result;
    $('output').value = result.output;
    $('before-size').textContent = bytes(result.before);
    $('after-size').textContent = bytes(result.after);

    const saved = result.before - result.after;
    const percent = result.before ? Math.round((saved / result.before) * 100) : 0;
    $('savings').innerHTML = `<b>${percent}%</b> smaller · ${bytes(saved)} saved`;

    $('report').innerHTML = result.report.length
      ? result.report.map((line) =>
          `<li>${line.label} <span class="count">×${line.count}</span>` +
          (line.saved ? ` <span class="count">−${line.saved} chars</span>` : '') + '</li>').join('')
      : '<li class="none">Nothing to remove — this file is already tidy.</li>';

    paint($('preview-before'), source);
    paint($('preview-after'), result.output);

    const notes = [`${bytes(result.before)} → ${bytes(result.after)}`];
    if (!result.hasTitle) notes.push('no <title>: consider adding one for screen readers');
    setStatus(notes.join(' · '), 'ok');
  }

  function readFile(file) {
    const reader = new FileReader();
    reader.onload = () => { $('input').value = String(reader.result); run(); };
    reader.onerror = () => setStatus('Could not read that file.', 'err');
    reader.readAsText(file);
  }

  $('input').addEventListener('input', run);
  $('precision').addEventListener('input', run);
  $('keep-title').addEventListener('change', run);

  $('file').addEventListener('change', (e) => {
    if (e.target.files[0]) readFile(e.target.files[0]);
    e.target.value = '';
  });

  $('btn-sample').addEventListener('click', () => { $('input').value = SAMPLE; run(); });
  $('btn-clear').addEventListener('click', () => { $('input').value = ''; run(); });

  $('btn-copy').addEventListener('click', async () => {
    if (!last) { setStatus('Nothing to copy yet.', 'err'); return; }
    try {
      await navigator.clipboard.writeText($('output').value);
      setStatus('Result copied.', 'ok');
    } catch {
      setStatus('Clipboard blocked by the browser — select the output and copy manually.', 'err');
    }
  });

  const drop = $('drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });

  $('input').value = SAMPLE;
  run();
})();
