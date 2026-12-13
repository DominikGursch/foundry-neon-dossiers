// DOM coordinates use the renderer's CSS pixels, not its device-pixel resolution.
export function sceneTransform(matrix, dimensions, rendererRect, overlayRect) {
  const { a, b, c, d, tx, ty } = matrix;
  const { sceneX = 0, sceneY = 0 } = dimensions;
  return {
    a, b, c, d,
    tx: tx + a * sceneX + c * sceneY + rendererRect.left - overlayRect.left,
    ty: ty + b * sceneX + d * sceneY + rendererRect.top - overlayRect.top
  };
}

export function scenePoint(matrix, dimensions, rendererRect, x, y) {
  const { a, b, c, d, tx, ty } = matrix;
  const determinant = a * d - b * c;
  if (!Number.isFinite(determinant) || determinant === 0) throw new Error("Invalid canvas transform");
  const dx = x - rendererRect.left - tx, dy = y - rendererRect.top - ty;
  return {
    x: ((d * dx - c * dy) / determinant - (dimensions.sceneX ?? 0)) / dimensions.sceneWidth,
    y: ((a * dy - b * dx) / determinant - (dimensions.sceneY ?? 0)) / dimensions.sceneHeight
  };
}

export function fitSceneView(dimensions, renderer, layout, leftBand, rightBand) {
  const left = Math.max(renderer.left, layout.left, leftBand.right);
  const right = Math.min(renderer.left + renderer.width, layout.right, rightBand.left);
  const top = Math.max(renderer.top, layout.top);
  const bottom = Math.min(renderer.top + renderer.height, layout.bottom);
  const width = right - left, height = bottom - top;
  if (![width, height, dimensions.sceneWidth, dimensions.sceneHeight].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error("Invalid map viewport dimensions");
  }

  const scale = Math.min(width / dimensions.sceneWidth, height / dimensions.sceneHeight) * 0.96;
  return {
    x: (dimensions.sceneX ?? 0) + dimensions.sceneWidth / 2 -
      ((left + right) / 2 - (renderer.left + renderer.width / 2)) / scale,
    y: (dimensions.sceneY ?? 0) + dimensions.sceneHeight / 2 -
      ((top + bottom) / 2 - (renderer.top + renderer.height / 2)) / scale,
    scale
  };
}

export function focusSceneView(dimensions, renderer, layout, leftBand, rightBand, point) {
  fitSceneView(dimensions, renderer, layout, leftBand, rightBand);
  if (![point.x, point.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new Error("Invalid map focus");
  }
  const scale = 1;
  const left = Math.max(renderer.left, layout.left, leftBand.right);
  const right = Math.min(renderer.left + renderer.width, layout.right, rightBand.left);
  const top = Math.max(renderer.top, layout.top);
  const bottom = Math.min(renderer.top + renderer.height, layout.bottom);
  return {
    x: (dimensions.sceneX ?? 0) + point.x * dimensions.sceneWidth -
      ((left + right) / 2 - (renderer.left + renderer.width / 2)) / scale,
    y: (dimensions.sceneY ?? 0) + point.y * dimensions.sceneHeight -
      ((top + bottom) / 2 - (renderer.top + renderer.height / 2)) / scale,
    scale
  };
}

export function visibleNavigationBounds(navigation, viewport) {
  const controls = [...navigation.querySelectorAll(".ui-control, .scene, button, a, input, select, [role='button'], [data-action]")];
  if (!controls.length) controls.push(navigation);
  const rects = [];
  for (const control of controls) {
    const rect = control.getBoundingClientRect();
    let left = Math.max(0, rect.left), right = Math.min(viewport.width, rect.right);
    let top = Math.max(0, rect.top), bottom = Math.min(viewport.height, rect.bottom);
    for (let ancestor = control; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        right = left;
        break;
      }
      if (ancestor === control) continue;
      const clipX = ["hidden", "clip", "auto", "scroll"].includes(style.overflowX);
      const clipY = ["hidden", "clip", "auto", "scroll"].includes(style.overflowY);
      if (clipX || clipY) {
        const clip = ancestor.getBoundingClientRect();
        if (clipX) { left = Math.max(left, clip.left); right = Math.min(right, clip.right); }
        if (clipY) { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
      }
    }
    if (right > left && bottom > top) rects.push({ left, right, top, bottom });
  }
  if (!rects.length) return null;
  const left = Math.min(...rects.map(rect => rect.left));
  const right = Math.max(...rects.map(rect => rect.right));
  const top = Math.min(...rects.map(rect => rect.top));
  const bottom = Math.max(...rects.map(rect => rect.bottom));
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

export function hudBounds(viewport, controls) {
  const gap = 8;
  const visible = rect => rect && rect.width > 0 && rect.height > 0 &&
    rect.right > 0 && rect.left < viewport.width && rect.bottom > 0 && rect.top < viewport.height;
  const edges = (rects, edge) => rects.filter(visible).map(rect => rect[edge]);
  const navigation = controls.top.filter(visible);
  const tallNavigation = navigation.filter(rect => rect.bottom > viewport.height * 0.25);
  const left = edges([...controls.left, ...tallNavigation], "right");
  const right = edges(controls.right, "left");
  const top = edges(navigation.filter(rect => !tallNavigation.includes(rect)), "bottom");
  const bottom = edges(controls.bottom, "top");
  return {
    left: Math.max(0, left.length ? Math.max(...left) + gap : 110),
    right: Math.max(0, right.length ? viewport.width - Math.min(...right) + gap : 320),
    top: Math.max(0, top.length ? Math.max(...top) + gap : 64),
    bottom: Math.max(0, bottom.length ? viewport.height - Math.min(...bottom) + gap : 50)
  };
}
