import { describe, it, expect } from 'vitest';
import { isGoHome } from './goHome.js';
describe('go home (every enabled language)', () => {
  it('matches the home phrases', () => {
    for (const t of ['go home', 'Home.', 'home page', 'Go to the home page please', 'home par jao', 'ghar jao', 'main page', 'mukhya page', 'घर जाओ', 'होम पेज', 'ಮನೆಗೆ ಹೋಗಿ', 'ಹೋಮ್ ಪೇಜ್', 'घरी जा']) expect(isGoHome(t)).toBe(true);
  });
  it('does not match other lines that mention home', () => {
    for (const t of ['Ravi ka order home delivery', 'home delivery 500', 'ghar ka kaam', 'Promise Ledger kholo', '']) expect(isGoHome(t)).toBe(false);
  });
});
