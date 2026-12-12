// client/modules/AccessHub.tsx — Access: every way to run the shop without sight, hearing, speech, hands or reading.
// Each mode is a switch on this device (also by voice: "Deaf Mode chalu karo"). The modes change how the app is shown
// and heard; they never write anything.
import React from 'react';
import { ACCESS_MODES, ACCESS_NAMES, ACCESS_LINES, type AccessMode } from '@zubaan/shared';
import { PageHead, Chip } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { pick, appLang2, useAccess, setAccess } from '../voice/accessState';

const ART: Record<AccessMode, { icon: string; tone: string; needs: [string, string] }> = {
  blindfold: { icon: 'eyeOff', tone: '#f472b6', needs: ['Speaker; camera for notes', 'Speaker; note ke liye camera'] },
  deaf: { icon: 'captions', tone: '#60a5fa', needs: ['Microphone for captions', 'Caption ke liye mic'] },
  signspeak: { icon: 'hand', tone: '#2dd4bf', needs: ['Camera (laptop webcam works)', 'Camera (laptop ka webcam chalega)'] },
  headcontrol: { icon: 'face', tone: '#fbbf24', needs: ['Camera facing you', 'Aapki taraf camera'] },
  notext: { icon: 'grid', tone: '#a78bfa', needs: ['Speaker', 'Speaker'] },
};
const SCREEN: Partial<Record<AccessMode, string>> = { blindfold: 'blindfold', deaf: 'deaf-mode', signspeak: 'sign-speak' };

export const AccessHub: React.FC<{ navigate: (screen: string) => void }> = ({ navigate }) => {
  const L = appLang2();
  const a = useAccess();
  const on = ACCESS_MODES.filter((m) => a[m]).length;
  return (
    <div className="zb-page ax-page" data-voice="access-screen" data-testid="access">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="access" size={20} />Access</span>}
        sub={pick('Anyone can run the shop: without sight, hearing, speech, hands or reading. Each mode works by voice too.', 'Koi bhi dukaan chala sake: bina dekhe, bina sune, bina bole, bina haath, bina padhe. Har mode awaaz se bhi chalta hai.')}
        actions={<Chip tone={on ? 'ok' : undefined}>{pick(`${on} on`, `${on} chalu`)}</Chip>}
      />
      <div className="ax-grid">
        {ACCESS_MODES.map((m) => {
          const art = ART[m]; const isOn = a[m]; const screen = SCREEN[m];
          return (
            <article key={m} className={`ax-card ${isOn ? 'ax-on' : ''}`} style={{ ['--ax' as any]: art.tone }} data-testid={`ax-card-${m}`}>
              <div className="ax-icon"><Icon name={art.icon} size={30} /></div>
              <div className="ax-body">
                <h3>{ACCESS_NAMES[m][L]}</h3>
                <p>{ACCESS_LINES[m][L]}</p>
                <small>{pick('Needs: ', 'Chahiye: ')}{L === 'en' ? art.needs[0] : art.needs[1]}</small>
              </div>
              <div className="ax-actions">
                <button type="button" role="switch" aria-checked={isOn} data-voice={`ax-mode-${m}`} data-testid={`ax-mode-${m}`} className={`ax-switch ${isOn ? 'ax-switch-on' : ''}`} onClick={() => setAccess(m, !isOn)} aria-label={ACCESS_NAMES[m][L]}>
                  <span className="ax-knob" />
                </button>
                {screen === 'blindfold' && <button type="button" className="zb-btn" data-voice="ax-open-blindfold" onClick={() => navigate('blindfold')}>{pick('Open', 'Kholo')}</button>}
                {screen === 'deaf-mode' && <button type="button" className="zb-btn" data-voice="ax-open-deaf-mode" onClick={() => navigate('deaf-mode')}>{pick('Open', 'Kholo')}</button>}
                {screen === 'sign-speak' && <button type="button" className="zb-btn" data-voice="ax-open-sign-speak" onClick={() => navigate('sign-speak')}>{pick('Open', 'Kholo')}</button>}
                {m === 'headcontrol' && !isOn && <button type="button" className="zb-btn" data-voice="ax-try-head" onClick={() => setAccess('headcontrol', true)}>{pick('Try', 'Aazmao')}</button>}
              </div>
            </article>
          );
        })}
      </div>
      <section className="zb-card ax-say">
        <h3 className="zb-section">{pick('Say', 'Boliye')}</h3>
        <ul>
          <li>"{pick('Blindfold mode on', 'Blindfold mode chalu karo')}" · "{pick('which note is this', 'kaunsa note hai')}" · "{pick('bill 365, gave 500', 'bill 365, 500 diye')}"</li>
          <li>{pick('"Deaf mode on" · "Sign Speak on" · "Head control on" · "No text mode on"', '"Deaf mode chalu karo" · "Sign Speak chalu karo" · "Head control chalu karo" · "No text mode chalu karo"')}</li>
          <li>{pick('Head Control: turn your head to move the pointer; close your eyes for a moment to tap; rest on a button to tap it; smile to say yes.', 'Head Control: sir ghumaane se pointer chalta hai; aankh pal bhar band karne se button dabta hai; button par rukne se bhi dabta hai; muskaan se haan.')}</li>
        </ul>
        <p className="zb-sub">{pick('Camera and microphone open only on this device and only after the browser asks you (localhost or https). Hand and face tracking run here; only Blindfold\'s single note photo is sent to be read, and it is not kept.', 'Camera aur mic sirf isi device par, browser ke poochhne ke baad khulte hain (localhost ya https). Haath aur chehre ki pehchaan yahin hoti hai; sirf Blindfold ka ek note photo padhne bheja jaata hai, aur rakha nahi jaata.')}</p>
      </section>
    </div>
  );
};
