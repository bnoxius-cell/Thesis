// Tiling a class photo for face detection (plan 44, section 5). The SSD detector shrinks whatever it is
// given to 512 px, so the back rows of a big photo lose their faces; running it on overlapping tiles keeps
// small faces big enough to find. Pure, so the server's tests can import it.
// A box is { x, y, width, height, score } in pixels.

export const DEFAULT_TILING = Object.freeze({ tile: 1024, overlap: 0.2 });
// Detections from neighbouring tiles that overlap more than this are one face.
export const MERGE_IOU = 0.4;
// A box this close to a tile's inner edge is a face cut in half by the tile.
const EDGE_PX = 2;

// Where tiles of `tile` px start along one side, evenly spread so the last ends at the edge and
// neighbours overlap by at least `overlap` of a tile.
function starts(length, tile, overlap) {
  if (length <= tile) return [0];
  const count = Math.ceil((length - tile) / (tile * (1 - overlap))) + 1;
  return Array.from({ length: count }, (_, index) => Math.round((index * (length - tile)) / (count - 1)));
}

// The tiles covering a width x height image, row by row: [{ x, y, width, height }]. An image that fits in
// one tile is one tile the size of the image.
export function tilesFor(width, height, { tile, overlap } = DEFAULT_TILING) {
  const size = { width: Math.min(tile, width), height: Math.min(tile, height) };
  return starts(height, tile, overlap)
    .flatMap((y) => starts(width, tile, overlap).map((x) => ({ x, y, ...size })));
}

// A tile's detections in image pixels, without faces cut by an edge the tile shares with a neighbour.
// Any face narrower than the overlap is whole in some tile; bigger ones come from the whole-photo pass.
export function facesFromTile(boxes, tile, imageWidth, imageHeight) {
  const cutAt = {
    left: tile.x > 0,
    top: tile.y > 0,
    right: tile.x + tile.width < imageWidth,
    bottom: tile.y + tile.height < imageHeight,
  };
  return boxes
    .filter((box) => !(
      (cutAt.left && box.x <= EDGE_PX)
      || (cutAt.top && box.y <= EDGE_PX)
      || (cutAt.right && box.x + box.width >= tile.width - EDGE_PX)
      || (cutAt.bottom && box.y + box.height >= tile.height - EDGE_PX)
    ))
    .map((box) => ({ ...box, x: box.x + tile.x, y: box.y + tile.y }));
}

// Intersection over union of two boxes, 0 to 1.
export function iou(a, b) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

// One box per face: the best-scoring box wins over any box overlapping it more than `limit`.
// Answers the kept boxes, best score first.
export function mergeDetections(boxes, limit = MERGE_IOU) {
  const kept = [];
  [...boxes]
    .sort((a, b) => b.score - a.score)
    .forEach((box) => {
      if (kept.every((other) => iou(box, other) <= limit)) kept.push(box);
    });
  return kept;
}
