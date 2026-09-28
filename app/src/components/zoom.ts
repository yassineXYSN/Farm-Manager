// The arithmetic of a pinch-to-zoom image, kept free of React so it is
// tested. The image is drawn fitted in its view and centred; zooming scales
// it around the view's centre, then translates it.

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** The image's size once fitted inside the view ("contain"). */
export function fitSize(image: Size, view: Size): Size {
  const ratio = Math.min(view.width / image.width, view.height / image.height);
  return { width: image.width * ratio, height: image.height * ratio };
}

/** A translation that never shows past the image's edges (none at all when it fits). */
export function clampTranslation(translation: Point, scale: number, content: Size, view: Size): Point {
  const maxX = Math.max(0, (content.width * scale - view.width) / 2);
  const maxY = Math.max(0, (content.height * scale - view.height) / 2);
  const clamp = (value: number, max: number) => Math.min(max, Math.max(-max, value)) || 0;
  return { x: clamp(translation.x, maxX), y: clamp(translation.y, maxY) };
}

/** The translation that keeps the point under the fingers (`focal`, in view coordinates) still while the scale changes. */
export function zoomAround(focal: Point, fromScale: number, toScale: number, translation: Point, view: Size): Point {
  const fx = focal.x - view.width / 2;
  const fy = focal.y - view.height / 2;
  return {
    x: fx - (toScale * (fx - translation.x)) / fromScale || 0,
    y: fy - (toScale * (fy - translation.y)) / fromScale || 0,
  };
}
