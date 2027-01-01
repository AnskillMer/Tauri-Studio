import { describe, expect, it } from 'vitest';
import { computeAlignment, computeDistribution, nodeBox, type AlignBox } from '../align';

const boxes: AlignBox[] = [
  { id: 'a', x: 10, y: 20, width: 100, height: 40 },
  { id: 'b', x: 60, y: 80, width: 40, height: 60 },
  { id: 'c', x: 200, y: 10, width: 80, height: 20 },
];

describe('выравнивание выбранных компонентов', () => {
  it('выравнивает по левому, правому краю и центру по горизонтали', () => {
    expect(computeAlignment(boxes, 'left')).toEqual({
      b: { x: 10, y: 80 },
      c: { x: 10, y: 10 },
    });
    expect(computeAlignment(boxes, 'right')).toEqual({
      a: { x: 180, y: 20 },
      b: { x: 240, y: 80 },
    });
    // Общий центр: left=10, right=280 => centerX=145; a: 145-50=95, b: 145-20=125.
    expect(computeAlignment(boxes, 'centerH')).toEqual({
      a: { x: 95, y: 20 },
      b: { x: 125, y: 80 },
      c: { x: 105, y: 10 },
    });
  });

  it('выравнивает по верхнему, нижнему краю и центру по вертикали', () => {
    expect(computeAlignment(boxes, 'top')).toEqual({
      a: { x: 10, y: 10 },
      b: { x: 60, y: 10 },
    });
    // top=10, bottom=140 => centerY=75; a: 75-20=55, b: 75-30=45.
    expect(computeAlignment(boxes, 'middleV')).toEqual({
      a: { x: 10, y: 55 },
      b: { x: 60, y: 45 },
      c: { x: 200, y: 65 },
    });
    expect(computeAlignment(boxes, 'bottom')).toEqual({
      a: { x: 10, y: 100 },
      c: { x: 200, y: 120 },
    });
  });

  it('не двигает уже выровненные компоненты и требует минимум два', () => {
    expect(computeAlignment([{ id: 'a', x: 5, y: 5, width: 10, height: 10 }], 'left')).toEqual({});
    expect(computeAlignment([
      { id: 'a', x: 5, y: 1, width: 10, height: 10 },
      { id: 'b', x: 5, y: 50, width: 20, height: 10 },
    ], 'left')).toEqual({});
  });
});

describe('распределение компонентов', () => {
  it('распределяет по горизонтали с равными промежутками, сохраняя крайние', () => {
    const wide: AlignBox[] = [
      { id: 'a', x: 0, y: 0, width: 20, height: 20 },
      { id: 'b', x: 30, y: 5, width: 20, height: 20 },
      { id: 'c', x: 200, y: 10, width: 20, height: 20 },
    ];
    // start=0, end=220, totalSizes=60 => gap=(220-0-60)/2=80; a=0, b=100, c=200.
    expect(computeDistribution(wide, 'horizontal')).toEqual({ b: { x: 100, y: 5 } });
  });

  it('распределяет по вертикали и не трогает компонент посередине, если он уже на месте', () => {
    const tall: AlignBox[] = [
      { id: 'a', x: 0, y: 0, width: 20, height: 20 },
      { id: 'b', x: 10, y: 100, width: 20, height: 20 },
      { id: 'c', x: 0, y: 200, width: 20, height: 20 },
    ];
    // start=0, end=220, sizes=60 => gap=80; a=0, b=100, c=200 — всё уже на месте.
    expect(computeDistribution(tall, 'vertical')).toEqual({});
    expect(computeDistribution(tall.slice(0, 2), 'vertical')).toEqual({});
    expect(computeDistribution([], 'horizontal')).toEqual({});
  });

  it('nodeBox переносит координаты и размеры узла', () => {
    expect(nodeBox({ id: 'x', props: { x: 1, y: 2, width: 3, height: 4 } })).toEqual({ id: 'x', x: 1, y: 2, width: 3, height: 4 });
  });
});
