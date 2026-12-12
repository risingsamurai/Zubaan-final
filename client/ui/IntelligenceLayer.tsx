import React, { useState } from 'react';
import { tx } from '@zubaan/shared';

export interface ModuleRowData {
  id: string;
  indexMarker: string;
  name: string;
  description: string;
  giantValue: string | number;
  unitLabel: string;
}

interface IntelligenceLayerProps {
  rows: ModuleRowData[];
  onSelect: (id: string) => void;
  highlightedRowId?: string | null;
}

export const IntelligenceLayer: React.FC<IntelligenceLayerProps> = ({
  rows,
  onSelect,
  highlightedRowId,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <section className="border-t border-[#1F1F1F]">
      <div className="px-6 md:px-12 py-12">
        <h2 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">
          {tx("Intelligence Layer")}
        </h2>
      </div>

      <div className="divide-y divide-[#1F1F1F]">
        {rows.map((row) => {
          const isSelected = hoveredId === row.id || highlightedRowId === row.id;

          return (
            <div
              key={row.id}
              role="link"
              tabIndex={0}
              data-voice={`nav-${row.id}`}
              onClick={() => onSelect(row.id)}
              onKeyDown={(e) => e.key === 'Enter' && onSelect(row.id)}
              onMouseEnter={() => setHoveredId(row.id)}
              onMouseLeave={() => setHoveredId(null)}
              className={`min-h-[220px] px-6 md:px-12 py-8 flex flex-col md:flex-row justify-between items-start md:items-center cursor-pointer transition-colors duration-250 select-none relative ${
                isSelected ? 'bg-[#F8F8F8] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-[#FAFAFA]'
              }`}
            >
              {/* Left Column: Index & Name */}
              <div className="w-full md:w-64 mb-4 md:mb-0">
                <span
                  className={`text-xs font-mono block mb-2 ${
                    isSelected ? 'text-[#555555]' : 'text-[#8A8A8A]'
                  }`}
                >
                  {row.indexMarker}
                </span>
                <h3
                  className={`text-2xl font-normal tracking-tight ${
                    isSelected ? 'text-[#0A0A0A]' : 'text-[#FAFAFA]'
                  }`}
                >
                  {row.name}
                </h3>
              </div>

              {/* Middle Column: Description */}
              <div className="max-w-md mb-4 md:mb-0">
                <p
                  className={`text-sm md:text-base leading-relaxed ${
                    isSelected ? 'text-[#555555]' : 'text-[#8A8A8A]'
                  }`}
                >
                  {row.description}
                </p>
              </div>

              {/* Right Area: Giant Value with Unit Label */}
              <div className="flex flex-col items-end">
                <span
                  className={`text-xl md:text-2xl font-light tracking-tight leading-none transition-colors duration-250 ${
                    isSelected ? 'text-[#0A0A0A]' : 'text-[#D4D4D4]'
                  }`}
                >
                  {row.giantValue}
                </span>
                <span
                  className={`text-xs font-mono uppercase tracking-wider mt-1 ${
                    isSelected ? 'text-[#555555]' : 'text-[#8A8A8A]'
                  }`}
                >
                  {row.unitLabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
