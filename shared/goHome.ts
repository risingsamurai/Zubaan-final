// shared/goHome.ts — "go home" in every enabled language: the whole line asks for the home page (/). Matched by code
// (the fast path, under 100 ms, even while she speaks); Gemini also has nav_home for other phrasings.
const PHRASES = [
  // English
  'go home', 'home', 'home page', 'homepage', 'go to home', 'go to the home page', 'go to home page', 'main page', 'go to the main page',
  'go to main page', 'take me home', 'back to home', 'back home', 'open home', 'open the home page', 'home screen', 'go to the home screen',
  // Hindi (Roman and Devanagari)
  'home par jao', 'home pe jao', 'home page par jao', 'home page pe jao', 'ghar jao', 'ghar chalo', 'mukhya page', 'mukhya page par jao',
  'main page par jao', 'home kholo', 'home page kholo', 'होम', 'होम पेज', 'होम पर जाओ', 'होम पे जाओ', 'घर जाओ', 'मुख्य पेज', 'मुख्य पेज पर जाओ', 'होम पेज खोलो',
  // Kannada
  'ಮನೆಗೆ ಹೋಗಿ', 'ಹೋಮ್', 'ಹೋಮ್ ಪೇಜ್', 'ಹೋಮ್‌ಗೆ ಹೋಗಿ', 'ಹೋಮ್ ಗೆ ಹೋಗಿ', 'ಮುಖ್ಯ ಪುಟ', 'ಮುಖ್ಯ ಪುಟಕ್ಕೆ ಹೋಗಿ',
  // Marathi
  'घरी जा', 'होम पेजवर जा', 'मुख्य पान', 'मुख्य पानावर जा',
];
const norm = (s: string) => String(s || '').toLowerCase().replace(/[.,!?।"']/g, ' ').replace(/\b(please|zubaan|ji|abhi|now)\b/g, ' ').replace(/\s+/g, ' ').trim();
const SET = new Set(PHRASES.map(norm));
/** true when the whole line asks to go to the home page. */
export function isGoHome(text: string): boolean { return SET.has(norm(text)); }
