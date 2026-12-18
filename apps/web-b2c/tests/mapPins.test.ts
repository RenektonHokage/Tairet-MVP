import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pinOffsets } from "../src/components/discovery/map/pinLayout";
import {
  constrainMapCamera, dragCamera, grid, mapWidth, mapHeight, maxScale, sanberOrigin, wheelFactor,
} from "../src/components/discovery/map/projection";

const mobile = { width: 390, height: 440, x: 1000, y: 790, scale: 0.37 };

test("Initial framing and minimum zoom leave room to pan in both directions", () => {
  for (const width of [350, 390, 880, 1375, 1534, 1920]) {
    for (const x of [100, mapWidth / 2, mapWidth - 20]) {
      const view = constrainMapCamera({ x, y: 1250, scale: 0 }, width, 340, true);
      for (const dx of [-85, 85]) {
        const next = constrainMapCamera({ ...view, x: view.x - dx / view.scale }, width, 340);
        assert.ok(Math.abs((view.x - next.x) * view.scale - dx) < 0.01);
      }
    }
  }
});

test("Three venues at one address form a triangle and each remains selectable", () => {
  const site = { x: 1550, y: 1200 };
  for (const scale of [0.35, 1.8, 4, 16]) {
    const [a, b, c] = pinOffsets([site, site, site], { ...mobile, scale }, "venue");
    assert.ok(a.y < 0 && b.x > 20 && c.x < -20 && b.y === c.y);
    for (const [p, q] of [[a, b], [a, c], [b, c]]) {
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 49);
    }
    const pair = pinOffsets([site, site], { ...mobile, scale }, "venue");
    assert.ok(Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y) >= 49);
  }
});

test("Both local atlases cover every camera tile, including the northern and southern edges", () => {
  for (const [file, origin] of [
    ["postlaunch/asuncion-vectors.json", grid],
    ["cities/sanber-vectors.json", sanberOrigin],
  ] as const) {
    const data = JSON.parse(readFileSync("src/assets/" + file, "utf8"));
    assert.deepEqual(data.origin, [origin.firstX, origin.firstY]);
    assert.deepEqual(data.size, [grid.columns, grid.rows]);
    for (let x = 0; x < grid.columns; x++) {
      for (let y = 0; y < grid.rows; y++) {
        assert.ok(data.tiles[x + "/" + y], file + " missing " + x + "/" + y);
      }
    }
  }
});

test("Zooming out and panning to any corner keep the entire viewport inside the atlas", () => {
  for (const [width, height] of [[854, 432], [1377, 500], [390, 565], [374, 718], [352, 340]]) {
    for (const scale of [0.01, 0.42, 1, 4, 32]) {
      for (const x of [-10000, 758, mapWidth + 20]) {
        for (const y of [-10000, 768, mapHeight + 20]) {
          const view = constrainMapCamera({ x, y, scale }, width, height);
          assert.ok(view.scale <= maxScale);
          assert.ok(view.x * view.scale >= width / 2);
          assert.ok((mapWidth - view.x) * view.scale >= width / 2);
          assert.ok(view.y * view.scale >= height / 2);
          assert.ok((mapHeight - view.y) * view.scale >= height / 2);
        }
      }
    }
  }
});

test("The camera stays on the same point when a resized map still fits", () => {
  const view = { x: 1031, y: 795, scale: 1.8 };
  assert.deepEqual(constrainMapCamera(view, 390, 440), view);
  assert.deepEqual(constrainMapCamera(view, 1440, 780), view);
});

test("A drag can reverse immediately after hitting any atlas edge", () => {
  const { width, height } = mobile;
  const start = { x: width / 2, y: height / 2 };
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const end = { x: start.x + dx * 2000, y: start.y + dy * 2000 };
    const back = { x: end.x - dx * 50, y: end.y - dy * 50 };
    const edge = constrainMapCamera(dragCamera(mobile, start, end, 1, width, height), width, height);
    const next = constrainMapCamera(dragCamera(edge, end, back, 1, width, height), width, height);
    assert.ok(Math.abs((next.x - edge.x) * next.scale - dx * 50) < 1e-6);
    assert.ok(Math.abs((next.y - edge.y) * next.scale - dy * 50) < 1e-6);
  }
});

test("Pinch keeps the world point under the moving fingers even at the zoom limit", () => {
  const from = { x: 100, y: 112 }, to = { x: 117, y: 107 };
  const view = { ...mobile, scale: maxScale / 2 };
  const next = dragCamera(view, from, to, 3, view.width, view.height);
  assert.equal(next.scale, maxScale);
  for (const axis of ["x", "y"] as const) {
    const mid = (axis === "x" ? view.width : view.height) / 2;
    assert.equal((view[axis] + (from[axis] - mid) / view.scale - next[axis]) * next.scale + mid, to[axis]);
  }
});

test("Large wheel deltas are bounded and reversing zoom restores the original scale", () => {
  for (const ctrl of [true, false]) for (const step of [1, 100, 800]) {
    const zoom = wheelFactor(-step, ctrl);
    assert.ok(zoom > 1 && zoom < 1.25);
    assert.ok(Math.abs(zoom * wheelFactor(step, ctrl) - 1) < 1e-10);
  }
});

test("Nearby and coincident markers stay selectable without moving geographic anchors", () => {
  const points = [
    { x: 1031, y: 795 }, { x: 1031, y: 795 }, { x: 1031, y: 795 },
    { x: 1181, y: 782 }, { x: 1172, y: 783 }, { x: 1186, y: 791 }, { x: 1180, y: 796 },
  ].map(p => Object.freeze(p));
  for (const kind of ["venue", "party"] as const) {
    const offsets = pinOffsets(points, mobile, kind);
    const placed = offsets.map((delta, i) => ({
      x: points[i].x * mobile.scale + delta.x,
      y: points[i].y * mobile.scale + delta.y,
    }));
    for (const [i, pin] of placed.entries()) {
      for (const other of placed.slice(i + 1)) {
        assert.ok(Math.hypot(pin.x - other.x, pin.y - other.y) >= (kind === "venue" ? 44 : 41));
      }
    }
  }
});

test("Zoom restores each marker to its original position as soon as it fits", () => {
  const points = [{ x: 1000, y: 790 }, { x: 1020, y: 790 }];
  const zero = { x: 0, y: 0 };
  assert.notDeepEqual(pinOffsets(points, mobile, "venue")[1], zero);
  assert.deepEqual(pinOffsets(points, { ...mobile, scale: 3 }, "venue"), [zero, zero]);
  assert.deepEqual(pinOffsets(points.slice(1), mobile, "venue"), [zero]);
});

test("Short maps reserve enough room above the tip of a shared venue pin", () => {
  const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 120, y: 80 }];
  const frame = { ...mobile, height: 196, scale: 1 };
  const placed = pinOffsets(points, frame, "venue");
  const firstTip = frame.height / 2 - 40 + placed[0].y;
  assert.ok(firstTip >= 44);
  assert.ok(placed[1].x - placed[0].x >= 44);
  assert.equal(placed[1].y, placed[0].y);
  assert.deepEqual(placed[2], { x: 0, y: 0 });
});

test("Panning past an edge never changes a marker's offset, even when its neighbor leaves", () => {
  const points = [{ x: 1000, y: 790 }, { x: 1020, y: 790 }, { x: 1020, y: 790 }];
  for (const kind of ["venue", "party"] as const) {
    const fixed = pinOffsets(points, mobile, kind);
    for (const [x, y] of [[480, 790], [490, 790], [1535, 790], [1000, 215], [1000, 1375]]) {
      assert.deepEqual(pinOffsets(points, { ...mobile, x, y }, kind), fixed);
      assert.deepEqual(pinOffsets([points[0]], { ...mobile, x, y }, kind), [{ x: 0, y: 0 }]);
    }
  }
});

test("Nearby pins separate gradually as the zoom passes the collision threshold", () => {
  const points = [{ x: 1000, y: 790 }, { x: 1020, y: 790 }];
  for (const kind of ["venue", "party"] as const) {
    let previous = pinOffsets(points, { ...mobile, scale: 1 }, kind);
    for (let step = 1; step <= 200; step++) {
      const next = pinOffsets(points, { ...mobile, scale: 1 + step / 100 }, kind);
      next.forEach((delta, i) => {
        assert.ok(Math.hypot(delta.x - previous[i].x, delta.y - previous[i].y) < 0.11);
      });
      previous = next;
    }
  }
});
