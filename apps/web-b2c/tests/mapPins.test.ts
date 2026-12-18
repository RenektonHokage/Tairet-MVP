import test from "node:test";
import assert from "node:assert/strict";
import { pinOffsets } from "../src/components/discovery/map/pinLayout";

const mobile = { width: 390, height: 440, x: 1000, y: 790, scale: 0.37 };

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
