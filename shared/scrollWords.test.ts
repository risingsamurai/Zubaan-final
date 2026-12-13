import { describe, it, expect } from 'vitest';
import { parseScrollWords } from './scrollWords.js';
describe('scroll by voice', () => {
  it('maps the words of every enabled language', () => {
    expect(parseScrollWords('Scroll down')).toBe('down');
    expect(parseScrollWords('neeche karo')).toBe('down');
    expect(parseScrollWords('aur neeche')).toBe('down');
    expect(parseScrollWords('upar karo')).toBe('up');
    expect(parseScrollWords('top')).toBe('top');
    expect(parseScrollWords('upar jao')).toBe('top');
    expect(parseScrollWords('bottom')).toBe('bottom');
    expect(parseScrollWords('ಕೆಳಗೆ')).toBe('down');
    expect(parseScrollWords('नीचे करो')).toBe('down');
  });
  it('leaves other lines alone', () => {
    for (const t of ['Ravi ka order neeche wala', 'top up 500', 'go home', '']) expect(parseScrollWords(t)).toBeNull();
  });
});
