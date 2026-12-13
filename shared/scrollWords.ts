// shared/scrollWords.ts — "scroll down" / "neeche karo" / "top" … in every enabled language: the whole line asks to
// scroll the panel or page in front. Matched by code (fast path, instant, works while she speaks).
export type ScrollDir = 'down' | 'up' | 'top' | 'bottom';
const W: Record<ScrollDir, string[]> = {
  down: ['scroll down', 'down', 'go down', 'move down', 'show more', 'neeche', 'neeche karo', 'neeche jao', 'aur neeche', 'aur neeche karo', 'thoda neeche', 'neeche scroll karo',
    'नीचे', 'नीचे करो', 'नीचे जाओ', 'और नीचे', 'ಕೆಳಗೆ', 'ಕೆಳಗೆ ಹೋಗಿ', 'ಇನ್ನೂ ಕೆಳಗೆ', 'खाली', 'खाली जा'],
  up: ['scroll up', 'up', 'go up', 'move up', 'upar', 'upar karo', 'aur upar', 'thoda upar', 'upar scroll karo', 'ऊपर', 'ऊपर करो', 'और ऊपर', 'ಮೇಲೆ', 'ಇನ್ನೂ ಮೇಲೆ', 'वर', 'वर जा'],
  top: ['top', 'go to top', 'go to the top', 'scroll to top', 'scroll to the top', 'back to top', 'upar jao', 'sabse upar', 'shuru mein jao', 'सबसे ऊपर', 'ऊपर जाओ', 'ಮೇಲಕ್ಕೆ ಹೋಗಿ', 'ಮೇಲ್ಭಾಗ', 'सर्वात वर'],
  bottom: ['bottom', 'go to bottom', 'go to the bottom', 'scroll to bottom', 'scroll to the bottom', 'sabse neeche', 'aakhir mein jao', 'सबसे नीचे', 'ಕೊನೆಗೆ ಹೋಗಿ', 'ಕೆಳಭಾಗ', 'सर्वात खाली'],
};
const norm = (s: string) => String(s || '').toLowerCase().replace(/[.,!?।"']/g, ' ').replace(/\b(please|zubaan|ji)\b/g, ' ').replace(/\s+/g, ' ').trim();
const MAP = new Map<string, ScrollDir>();
for (const [d, list] of Object.entries(W) as Array<[ScrollDir, string[]]>) for (const w of list) MAP.set(norm(w), d);
export function parseScrollWords(text: string): ScrollDir | null { return MAP.get(norm(text)) ?? null; }
