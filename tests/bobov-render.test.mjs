import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderer } from '../dist/render.js';
import { createPlay } from '../dist/sim.js';

const bobov = { id: 'bobov', abbr: 'BOB', primary: '#222c43', secondary: '#e8dbbd' };

function canvasFrame(home, away, quality) {
  const paint = { hats: 0, fanHats: 0, goldCoats: 0, stripes: 0 };
  const gradient = { addColorStop() {} };
  let ellipse = false;
  const context = {
    setTransform() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    fillRect() {},
    beginPath() { ellipse = false; },
    moveTo() {},
    lineTo() {},
    closePath() {},
    rect() {},
    stroke() { if (this.strokeStyle === 'rgb(110 71 29)') paint.stripes++; },
    ellipse() { ellipse = true; },
    fill() {
      const rgb = /rgb\((\d+) (\d+) (\d+)\)/.exec(this.fillStyle);
      if (!rgb) return;
      const [r, g, b] = rgb.slice(1).map(Number);
      if (ellipse && r === 227 && g === 184 && b === 107) paint.goldCoats++;
      if (r >= 65 && r <= 112 && g >= 34 && g <= 75 && b >= 19 && b <= 52) {
        paint[ellipse ? 'fanHats' : 'hats']++;
      }
    },
  };
  const canvas = {
    getContext: type => type === '2d' ? context : null,
    getBoundingClientRect: () => ({ width: 1000, height: 680 }),
  };
  const renderer = createRenderer(canvas);
  renderer.render(createPlay({ yard: 32, seed: 4 }), { home, away, camera: 'madden', quality });
  renderer.destroy();
  return paint;
}

test('Bobov’s shtreimels render for the away team even at low quality', () => {
  const standard = canvasFrame({}, {}, 'low');
  const bobovAway = canvasFrame({}, bobov, 'low');
  assert.ok(bobovAway.hats > standard.hats + 30);
});

test('the Bobov home venue draws dressed fans in the Canvas fallback', () => {
  const bobovHome = canvasFrame({ ...bobov, venue: { roof: 'dome' } }, {}, 'high');
  const bobovAway = canvasFrame({}, bobov, 'high');
  assert.ok(bobovHome.fanHats > bobovAway.fanHats + 100);
});

test('Bobov wears the striped gold bekishe only when playing away', () => {
  for (const quality of ['high', 'low']) {
    const bobovAway = canvasFrame({}, bobov, quality);
    const bobovHome = canvasFrame(bobov, {}, quality);
    assert.ok(bobovAway.goldCoats > 50 && bobovAway.stripes > 20);
    assert.equal(bobovHome.goldCoats, 0);
    assert.equal(bobovHome.stripes, 0);
  }
});
