import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneTransform, scenePoint, fitSceneView, focusSceneView, hudBounds, visibleNavigationBounds } from "../scripts/canvas.js";

test("scene overlay and map picks agree across pan, zoom, padding and renderer offsets", () => {
  const dimensions = { sceneX: 120, sceneY: 80, sceneWidth: 2500, sceneHeight: 2400 };
  const renderer = { left: 15, top: 40 }, overlay = { left: 110, top: 190 };
  for (const matrix of [
    { a: 0.3, b: 0, c: 0, d: 0.3, tx: -400, ty: 70 },
    { a: 2, b: 0, c: 0, d: 2, tx: 80, ty: -700 },
    { a: 0, b: 1, c: -1, d: 0, tx: 800, ty: 100 }
  ]) {
    const transform = sceneTransform(matrix, dimensions, renderer, overlay);
    const source = { x: 0.36, y: 0.68 };
    const px = source.x * dimensions.sceneWidth, py = source.y * dimensions.sceneHeight;
    const x = transform.a * px + transform.c * py + transform.tx + overlay.left;
    const y = transform.b * px + transform.d * py + transform.ty + overlay.top;
    const result = scenePoint(matrix, dimensions, renderer, x, y);
    assert.ok(Math.abs(result.x - source.x) < 1e-12);
    assert.ok(Math.abs(result.y - source.y) < 1e-12);
  }
  assert.throws(() => scenePoint({ a: 0, b: 0, c: 0, d: 0, tx: 0, ty: 0 }, dimensions, renderer, 0, 0), /Invalid canvas/);
});

test("focus centers the requested location between the sidebars at 100 percent", () => {
  const renderer = { left: 20, top: 40, width: 1200, height: 800 };
  const layout = { left: 100, right: 1100, top: 120, bottom: 740 };
  const left = { right: 300 }, right = { left: 950 };
  const dimensions = { sceneX: 100, sceneY: 80, sceneWidth: 2500, sceneHeight: 1800 };
  for (const point of [{ x: 0, y: 0 }, { x: .23, y: .83 }, { x: 1, y: 1 }]) {
    const result = focusSceneView(dimensions, renderer, layout, left, right, point);
    assert.ok(Math.abs(renderer.left + renderer.width / 2 +
      (dimensions.sceneX + point.x * dimensions.sceneWidth - result.x) * result.scale - 625) < 1e-8);
    assert.ok(Math.abs(renderer.top + renderer.height / 2 +
      (dimensions.sceneY + point.y * dimensions.sceneHeight - result.y) * result.scale - 430) < 1e-8);
    assert.equal(result.scale, 1);
  }
  assert.throws(() => focusSceneView(dimensions, renderer, layout, left, right, { x: 2, y: 0 }, 1), /Invalid map focus/);
});

test("HUD bounds follow Foundry's visible controls as the sidebar changes", () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const controls = {
    left: [rect(10, 55, 75, 600)],
    right: [rect(1650, 10, 340, 950)],
    top: [rect(100, 10, 500, 60)],
    bottom: [rect(600, 930, 800, 60), rect(10, 880, 150, 100)]
  };
  assert.deepEqual(hudBounds({ width: 2000, height: 1000 }, controls),
    { left: 93, right: 358, top: 78, bottom: 128 });
  controls.right = [rect(1950, 10, 40, 500), rect(1650, 0, 0, 0)];
  assert.deepEqual(hudBounds({ width: 2000, height: 1000 }, controls),
    { left: 93, right: 58, top: 78, bottom: 128 });
  controls.top = [rect(100, 10, 500, 140)];
  assert.equal(hudBounds({ width: 2000, height: 1000 }, controls).top, 158);
  controls.top = [rect(100, 10, 350, 740)];
  assert.deepEqual(hudBounds({ width: 2000, height: 1000 }, controls),
    { left: 458, right: 58, top: 64, bottom: 128 },
    "a tall navigation list is kept alongside the HUD rather than crushing it vertically");
});

test("scene navigation uses visible controls, not oversized or clipped containers", () => {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = node => node.style ?? {};
  try {
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
    const node = (bounds, parentElement = null, style = {}) => ({ parentElement, style, getBoundingClientRect: () => bounds });
    const root = node(rect(100, 10, 225, 700));
    const header = node(rect(100, 10, 225, 30), root);
    const menu = node(rect(125, 50, 180, 30), root, { overflowY: "hidden" });
    const first = node(rect(125, 50, 180, 30), menu);
    const second = node(rect(125, 80, 180, 30), menu);
    const hidden = node(rect(125, 400, 180, 30), root, { display: "none" });
    const controls = [header, first, second, hidden];
    root.querySelectorAll = () => controls;
    const viewport = { width: 2000, height: 1000 };
    const navigation = visibleNavigationBounds(root, viewport);
    assert.deepEqual(navigation, rect(100, 10, 225, 70));
    assert.deepEqual(hudBounds(viewport, { left: [rect(10, 50, 70, 400)], right: [], top: [navigation], bottom: [] }),
      { left: 88, right: 320, top: 88, bottom: 50 });
    menu.getBoundingClientRect = () => rect(125, 50, 180, 500);
    second.getBoundingClientRect = () => rect(125, 400, 180, 30);
    const expanded = visibleNavigationBounds(root, viewport);
    assert.equal(hudBounds(viewport, { left: [rect(10, 50, 70, 400)], right: [], top: [expanded], bottom: [] }).left, 333);
    root.style.display = "none";
    assert.equal(visibleNavigationBounds(root, viewport), null);
  } finally {
    globalThis.getComputedStyle = original;
  }
});

test("fit uses the map area between sidebands and the full image without distortion", () => {
  const renderer = { left: 0, top: 0, width: 2000, height: 1000 };
  const layout = { left: 100, right: 1690, top: 195, bottom: 958 };
  const dimensions = { sceneX: 0, sceneY: 0, sceneWidth: 1446, sceneHeight: 1375 };
  const fit = fitSceneView(dimensions, renderer, layout, { right: 359 }, { left: 1455 });
  const visibleWidth = fit.scale * dimensions.sceneWidth, visibleHeight = fit.scale * dimensions.sceneHeight;
  assert.ok(visibleWidth <= 1455 - 359 && visibleHeight <= 958 - 195);
  assert.ok(visibleHeight >= (958 - 195) * .95, "map fills at least 95% of available height");
  assert.ok(Math.abs((renderer.width / 2 + (dimensions.sceneWidth / 2 - fit.x) * fit.scale) - (359 + 1455) / 2) < 1e-8);
  assert.ok(Math.abs((renderer.height / 2 + (dimensions.sceneHeight / 2 - fit.y) * fit.scale) - (195 + 958) / 2) < 1e-8);
  assert.throws(() => fitSceneView(dimensions, renderer, layout, { right: 1500 }, { left: 1455 }), /Invalid map viewport/);
});
