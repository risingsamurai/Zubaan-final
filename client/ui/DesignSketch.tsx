// client/ui/DesignSketch.tsx — the front and back sketch of a design spec (drawn by shared code from fixed shapes; no
// customer text goes into the SVG), used by Design Lock and by the customer's design page.
import React from 'react';
import { designSketchSvg, type DesignSpec } from '@zubaan/shared';

export const DesignSketch: React.FC<{ spec: DesignSpec; view: 'front' | 'back'; label: string; light?: boolean; testid?: string }> = ({ spec, view, label, light, testid }) => {
  const svg = designSketchSvg(spec, view, light ? { ink: '#111827', paper: '#ffffff', accent: '#0d9488' } : { ink: '#e5e7eb', paper: '#0b0f14', accent: '#2dd4bf' });
  return (
    <figure className={`dl-sketch ${light ? 'dl-sketch-light' : ''}`} data-testid={testid}>
      {/* the SVG text is built by code from a cleaned spec (fixed shapes and numbers only) */}
      <div className="dl-sketch-art" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>{label}</figcaption>
    </figure>
  );
};
