import { describe, expect, it } from 'vitest';

import type { Envelope } from './envelope.ts';
import { volumeView } from './envelope-view.ts';

const envelope: Envelope = {
  parcelArea: 100, cell: 1, runs: [[0, 0, 4], [0, 1, 4]], edges: [[[0, 0], [10, 0]]], streetEdges: [0],
  buildableArea: 8, footprint: 8, height: 6, volume: 48, cappedByRatio: false,
};

describe('volume constructible en perspective', () => {
  it('ne garde que les faces visibles, la cellule lointaine d’abord, le toit après ses côtés', () => {
    const { ground, faces } = volumeView(envelope, 0);
    expect(ground).toHaveLength(1);
    // Vu de face : une façade et un toit par rangée.
    expect(faces.map((f) => f.strength)).toEqual([100, 40, 100, 40]);
    expect(faces[0]!.points).toHaveLength(4);
    expect(faces[0]!.points[2]![1]).toBeLessThan(faces[0]!.points[1]![1]);
  });

  it('montre un pignon quand on tourne', () => {
    expect(new Set(volumeView(envelope, 35).faces.map((f) => f.strength))).toEqual(new Set([100, 75, 40]));
  });
});
