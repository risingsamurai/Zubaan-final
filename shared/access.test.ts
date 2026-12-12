import { describe, it, expect } from 'vitest';
import { parseAccessCommand, newFeatureCommand, designSendParts, classifyHand, classifyHands, fingersUp, SignComposer, headPose, headPointer, FaceGestures, DwellTimer, accessSaid, DEFAULT_GAIN, type Lm } from './access.js';

/** A right hand, palm to the camera, wrist at the bottom; each finger straight (up) or curled. */
function hand(up: [boolean, boolean, boolean, boolean, boolean], thumbDir: 'side' | 'up' | 'down' = 'side'): Lm[] {
  const p: Lm[] = new Array(21);
  p[0] = { x: 0.5, y: 0.8 };
  const base = [0.44, 0.48, 0.52, 0.56]; // index..pinky MCP x
  const fingers = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  fingers.forEach((ids, i) => {
    const x = base[i]; const yM = 0.6;
    p[ids[0]] = { x, y: yM };
    if (up[i + 1]) { p[ids[1]] = { x, y: yM - 0.07 }; p[ids[2]] = { x, y: yM - 0.12 }; p[ids[3]] = { x, y: yM - 0.17 }; }
    else { p[ids[1]] = { x, y: yM - 0.05 }; p[ids[2]] = { x, y: yM - 0.01 }; p[ids[3]] = { x, y: yM + 0.03 }; }
  });
  p[1] = { x: 0.45, y: 0.75 }; p[2] = { x: 0.41, y: 0.71 };
  if (up[0]) {
    if (thumbDir === 'up') { p[3] = { x: 0.40, y: 0.6 }; p[4] = { x: 0.40, y: 0.45 }; }
    else if (thumbDir === 'down') { p[2] = { x: 0.41, y: 0.66 }; p[3] = { x: 0.40, y: 0.76 }; p[4] = { x: 0.40, y: 0.86 }; }
    else { p[3] = { x: 0.34, y: 0.68 }; p[4] = { x: 0.27, y: 0.66 }; }
  } else { p[3] = { x: 0.44, y: 0.68 }; p[4] = { x: 0.47, y: 0.66 }; }
  return p;
}
const curled = [false, false, false, false] as const;
describe('Access modes', () => {
  it('turns a mode on or off only when a mode and an on/off word are both said', () => {
    expect(parseAccessCommand('blindfold mode chalu karo')).toEqual({ mode: 'blindfold', on: true });
    expect(parseAccessCommand('deaf mode band karo')).toEqual({ mode: 'deaf', on: false });
    expect(parseAccessCommand('turn on head control')).toEqual({ mode: 'headcontrol', on: true });
    expect(parseAccessCommand('sign speak shuru karo')).toEqual({ mode: 'signspeak', on: true });
    expect(parseAccessCommand('no-text mode on')).toEqual({ mode: 'notext', on: true });
    expect(parseAccessCommand('what is deaf mode about the customer')).toBeNull();
    expect(accessSaid('deaf', true, 'en')).toBe('Deaf Mode is on.');
  });
  it('knows the new screens by name', () => {
    expect(newFeatureCommand('smart cut kholo')).toBe('smart_cut');
    expect(newFeatureCommand('is blouse ka pattern banao')).toBe('smart_cut');
    expect(newFeatureCommand('design lock karo')).toBe('design_lock');
    expect(newFeatureCommand('picture bill dikhao')).toBe('picture_bill');
    expect(newFeatureCommand('yeh kaunsa note hai')).toBe('note_check');
    expect(newFeatureCommand('500 diye bill 365 kitna wapas')).toBe('change_calc');
    expect(newFeatureCommand('Sharma ji ka order kholo')).toBeNull();
    expect(newFeatureCommand('design Sunita ko bhej do')).toBe('design_lock');
    expect(newFeatureCommand('send the design to Kavya')).toBe('design_lock');
    expect(newFeatureCommand('haan bhej do')).toBeNull();
  });
  it('finds "send it" and the customer in a design sentence', () => {
    expect(designSendParts('Design lock boat neck, puff sleeves, Sunita ke liye, bhej do')).toEqual({ send: true, customer: 'Sunita' });
    expect(designSendParts('design Kavya ji ko bhej do')).toEqual({ send: true, customer: 'Kavya' });
    expect(designSendParts('send the design to Kavya')).toEqual({ send: true, customer: 'Kavya' });
    expect(designSendParts('design lock boat neck puff sleeves')).toEqual({ send: false, customer: null });
    expect(designSendParts('design lock, gala ko deep karo')).toEqual({ send: false, customer: null });
    expect(designSendParts('डिज़ाइन लॉक सुनीता के लिए भेज दो')).toEqual({ send: true, customer: 'सुनीता' });
  });
  it('reads hand signs: digits, two-hand sums, yes, no, delete, switch', () => {
    expect(fingersUp(hand([false, true, true, false, false]))).toEqual([false, true, true, false, false]);
    expect(classifyHand(hand([false, ...curled]))).toEqual({ kind: 'digit', n: 0 });
    expect(classifyHand(hand([false, true, false, false, false]))).toEqual({ kind: 'digit', n: 1 });
    expect(classifyHand(hand([false, true, true, true, false]))).toEqual({ kind: 'digit', n: 3 });
    expect(classifyHand(hand([false, true, true, true, true]))).toEqual({ kind: 'digit', n: 4 });
    expect(classifyHand(hand([true, true, true, true, true]))).toEqual({ kind: 'digit', n: 5 });
    expect(classifyHand(hand([true, ...curled], 'up'))).toEqual({ kind: 'yes' });
    expect(classifyHand(hand([true, ...curled], 'down'))).toEqual({ kind: 'no' });
    expect(classifyHand(hand([false, false, false, false, true]))).toEqual({ kind: 'delete' });
    expect(classifyHand(hand([true, false, false, false, true]))).toEqual({ kind: 'switch' });
    expect(classifyHands([hand([true, true, true, true, true]), hand([false, true, true, true, false])])).toEqual({ kind: 'digit', n: 8 });
  });
  it('a sign counts once when held, again only after the hand drops', () => {
    const c = new SignComposer(600, 300); const five = { kind: 'digit', n: 5 } as const; const none = { kind: 'none' } as const;
    const ev: any[] = [];
    for (let t = 0; t <= 1500; t += 100) { const e = c.update(five, t); if (e) ev.push([t, e]); }
    expect(ev).toEqual([[600, five]]);
    for (let t = 1600; t <= 2000; t += 100) c.update(none, t);
    let again = null as any; for (let t = 2100; t <= 2800 && !again; t += 100) again = c.update(five, t);
    expect(again).toEqual(five);
  });
  it('head turns move the pointer the way the person turns', () => {
    const face = (noseX: number, noseY = 0.5): Lm[] => { const p: Lm[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 })); p[234] = { x: 0.4, y: 0.5 }; p[454] = { x: 0.6, y: 0.5 }; p[10] = { x: 0.5, y: 0.35 }; p[152] = { x: 0.5, y: 0.65 }; p[1] = { x: noseX, y: noseY }; return p; };
    const c = { yaw: 0, pitch: 0, ...DEFAULT_GAIN };
    expect(headPointer(headPose(face(0.5))!, c)).toEqual({ x: 0.5, y: 0.5 });
    // the person turns to their right → nose moves left in the camera image → pointer moves right
    expect(headPointer(headPose(face(0.48))!, c).x).toBeGreaterThan(0.5);
    expect(headPointer(headPose(face(0.5, 0.53))!, c).y).toBeGreaterThan(0.5);
    expect(headPose([])).toBeNull();
  });
  it('a long blink taps, a normal blink does not; a held smile says yes once', () => {
    const g = new FaceGestures();
    const run = (blinkMs: number) => { let ev = null as any; let t = 10000 * Math.random(); g.update({ blink: 0, smile: 0 }, t); g.update({ blink: 0.9, smile: 0 }, t + 1); ev = g.update({ blink: 0.1, smile: 0 }, t + 1 + blinkMs); return ev; };
    expect(run(150)).toBeNull();
    expect(run(600)).toBe('tap');
    const evs: any[] = []; for (let t = 0; t <= 2000; t += 100) { const e = g.update({ blink: 0, smile: 0.8 }, 50000 + t); if (e) evs.push(e); }
    expect(evs).toEqual(['yes']);
    const d = new DwellTimer(1000); let fired = 0; for (let t = 0; t <= 3000; t += 100) if (d.update('btn-1', t)) fired++;
    expect(fired).toBe(1);
  });
});
