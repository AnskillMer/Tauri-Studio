/**
 * Pure geometry for aligning and distributing selected canvas nodes.
 * Coordinates are absolute project coordinates; rotation is ignored.
 */
export type AlignMode = 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';

export interface AlignBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MovePatch {
  x: number;
  y: number;
}

export function nodeBox(node: { id: string; props: { x: number; y: number; width: number; height: number } }): AlignBox {
  return { id: node.id, x: node.props.x, y: node.props.y, width: node.props.width, height: node.props.height };
}

/** Returns only the nodes whose position actually changes. */
export function computeAlignment(boxes: AlignBox[], mode: AlignMode): Record<string, MovePatch> {
  if (boxes.length < 2) return {};
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const top = Math.min(...boxes.map((box) => box.y));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const result: Record<string, MovePatch> = {};
  for (const box of boxes) {
    let x = box.x;
    let y = box.y;
    if (mode === 'left') x = left;
    else if (mode === 'centerH') x = Math.round(centerX - box.width / 2);
    else if (mode === 'right') x = right - box.width;
    else if (mode === 'top') y = top;
    else if (mode === 'middleV') y = Math.round(centerY - box.height / 2);
    else if (mode === 'bottom') y = bottom - box.height;
    if (x !== box.x || y !== box.y) result[box.id] = { x, y };
  }
  return result;
}

/**
 * Distributes nodes with equal gaps between neighbouring boxes, keeping the
 * first and last boxes in place. Needs at least three boxes to be meaningful.
 */
export function computeDistribution(boxes: AlignBox[], axis: DistributeAxis): Record<string, MovePatch> {
  if (boxes.length < 3) return {};
  const horizontal = axis === 'horizontal';
  const sorted = [...boxes].sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = horizontal ? first.x : first.y;
  const end = horizontal ? last.x + last.width : last.y + last.height;
  const totalSizes = sorted.reduce((sum, box) => sum + (horizontal ? box.width : box.height), 0);
  const gaps = sorted.length - 1;
  const gap = (end - start - totalSizes) / gaps;
  const result: Record<string, MovePatch> = {};
  let cursor = start;
  for (const box of sorted) {
    const x = horizontal ? Math.round(cursor) : box.x;
    const y = horizontal ? box.y : Math.round(cursor);
    if (x !== box.x || y !== box.y) result[box.id] = { x, y };
    cursor += (horizontal ? box.width : box.height) + gap;
  }
  return result;
}
