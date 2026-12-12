import React, { useState } from 'react';
import { getUiLang } from '@zubaan/shared';

export interface ArchitectureCardData {
  number: string;
  title: string;
  techLine: string;
  chips: string[];
  hoverText: string;
  hoverHi: string;
}

const CARDS: ArchitectureCardData[] = [
  {
    number: '01',
    title: 'Voice Layer',
    techLine: 'Browser speech, Sarvam, Wispr',
    chips: ['Realtime', 'Hindi', 'Kannada', 'Marathi'],
    hoverText: 'One mic session stays open; words appear as you speak and every clip is recorded.',
    hoverHi: 'Ek mic session khula rehta hai; bolte hi shabd dikhte hain aur har clip record hoti hai.',
  },
  {
    number: '02',
    title: 'Understanding Layer',
    techLine: 'Rules router plus optional LLM',
    chips: ['Hinglish', 'Numbers', 'Dates'],
    hoverText: 'Spoken amounts and dates like "one and a half thousand" or "in 4 days" become exact values, in every language.',
    hoverHi: '"dedh hazaar" ya "4 din mein" jaise bole gaye paise aur tareekh har bhasha mein sahi ankon mein badalte hain.',
  },
  {
    number: '03',
    title: 'Memory Layer',
    techLine: 'SQLite, hash-chained events',
    chips: ['SHA-256', 'Append-only', 'Versions'],
    hoverText: 'Every change is a new version; edits to old records are detectable.',
    hoverHi: 'Har badlaav naya version hai; purane record mein chhed-chhaad pakdi jaati hai.',
  },
  {
    number: '04',
    title: 'Orchestration',
    techLine: 'Express proposals engine',
    chips: ['Confirm', 'Context', 'Idempotent'],
    hoverText: 'Nothing is saved or sent until you say haan to the read-back.',
    hoverHi: 'Read-back par aap haan kahein, tabhi kuch save ya send hota hai.',
  },
  {
    number: '05',
    title: 'Delivery',
    techLine: 'Guest links, WhatsApp link',
    chips: ['No install', 'Voice reply', 'wa.me'],
    hoverText: 'The customer opens a link, hears the summary, and answers by voice.',
    hoverHi: 'Grahak link kholta hai, saransh sunta hai aur awaaz se jawab deta hai.',
  },
  {
    number: '06',
    title: 'Output',
    techLine: 'Timestamped record',
    chips: ['Replay', 'Verify', 'History'],
    hoverText: 'Replay the customer\'s own voice and verify the chain.',
    hoverHi: 'Grahak ki apni awaaz dobara suniye aur chain jaanchiye.',
  },
];

export const ArchitectureGrid: React.FC = () => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  return (
    <section className="px-6 md:px-12 py-16 border-t border-[#1F1F1F]">
      <h2 className="text-2xl font-semibold tracking-tight text-[#FAFAFA] mb-6">
        Architecture
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {CARDS.map((card, idx) => {
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={card.number}
              tabIndex={0}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`p-6 rounded-[2px] min-h-[270px] flex flex-col justify-between transition-all duration-250 cursor-pointer ${
                isHovered
                  ? 'bg-[#FFFFFF] text-[#0A0A0A] -translate-y-1 shadow-xl'
                  : 'bg-[#F2F2F2] text-[#0A0A0A]'
              }`}
            >
              <div>
                <span className="text-xl font-medium tracking-tight block">
                  {card.number} - {card.title}
                </span>
                <span className="text-sm text-[#555555] block mt-1">
                  {card.techLine}
                </span>
              </div>

              {/* Hover text fades in */}
              <div className="my-4 min-h-[48px] flex items-center">
                <p
                  className={`text-sm text-[#0A0A0A] leading-snug transition-opacity duration-200 ${
                    isHovered ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {getUiLang() === 'en' ? card.hoverText : getUiLang() === 'hi' ? card.hoverHi : card.hoverText}
                </p>
              </div>

              {/* Tag Chips */}
              <div className="flex flex-wrap gap-2">
                {card.chips.map((chip) => (
                  <span
                    key={chip}
                    className="px-2.5 py-1 bg-[#0A0A0A] text-white text-xs rounded-[2px] font-mono"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
