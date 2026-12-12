import { route } from '../shared/router.js';

interface TestCase {
  module: string;
  input: string;
}

const TEST_CASES: TestCase[] = [
  // ── Promise Ledger (15) ──
  { module: 'promise-ledger', input: 'promise ledger kholiye' },
  { module: 'promise-ledger', input: 'promise ledger pe jao' },
  { module: 'promise-ledger', input: 'प्रॉमिस लेजर kholo' },
  { module: 'promise-ledger', input: 'ledger open karo' },
  { module: 'promise-ledger', input: 'promise ledger dikhao' },
  { module: 'promise-ledger', input: 'ledger dikhao' },
  { module: 'promise-ledger', input: 'go to promise ledger' },
  { module: 'promise-ledger', input: 'open ledger' },
  { module: 'promise-ledger', input: 'promise ledger' },
  { module: 'promise-ledger', input: 'प्रॉमिस लेजर' },
  { module: 'promise-ledger', input: 'order ledger' },
  { module: 'promise-ledger', input: 'promise ledger mein jao' },
  { module: 'promise-ledger', input: 'ledger pe chalo' },
  { module: 'promise-ledger', input: 'show promise ledger' },
  { module: 'promise-ledger', input: 'open promise ledger' },

  // ── ChainMind (15) ──
  { module: 'chainmind', input: 'chainmind kholiye' },
  { module: 'chainmind', input: 'chainmind pe jao' },
  { module: 'chainmind', input: 'चेनमाइंड kholo' },
  { module: 'chainmind', input: 'chain mind kholo' },
  { module: 'chainmind', input: 'चेन माइंड dikhao' },
  { module: 'chainmind', input: 'चैन माइंड' },
  { module: 'chainmind', input: 'chainmind' },
  { module: 'chainmind', input: 'open chainmind' },
  { module: 'chainmind', input: 'go to chainmind' },
  { module: 'chainmind', input: 'chainmind dikhao' },
  { module: 'chainmind', input: 'chain mind open karo' },
  { module: 'chainmind', input: 'parts supplier check karo' },
  { module: 'chainmind', input: 'brake pad nahi aaya' },
  { module: 'chainmind', input: 'blocked orders dikhao' },
  { module: 'chainmind', input: 'चेनमाइंड खोलिए' },

  // ── FutureSight (15) ──
  { module: 'futuresight', input: 'futuresight kholiye' },
  { module: 'futuresight', input: 'futuresight pe jao' },
  { module: 'futuresight', input: 'फ्यूचरसाइट kholo' },
  { module: 'futuresight', input: 'future site dikhao' },
  { module: 'futuresight', input: 'फ्यूचर साइट' },
  { module: 'futuresight', input: 'futuresight' },
  { module: 'futuresight', input: 'open futuresight' },
  { module: 'futuresight', input: 'go to futuresight' },
  { module: 'futuresight', input: 'risk dikhao' },
  { module: 'futuresight', input: 'kis order mein risk hai' },
  { module: 'futuresight', input: 'delay anumaan check karo' },
  { module: 'futuresight', input: 'futuresight open karo' },
  { module: 'futuresight', input: 'फ्यूचरसाइट खोलिए' },
  { module: 'futuresight', input: 'kaun kaun se kaam ruke hain' },
  { module: 'futuresight', input: 'kya due hai' },

  // ── VisualPromise (15) ──
  { module: 'visual-promise', input: 'visualpromise kholiye' },
  { module: 'visual-promise', input: 'visual promise kholo' },
  { module: 'visual-promise', input: 'विज़ुअल प्रॉमिस dikhao' },
  { module: 'visual-promise', input: 'visualpromise pe jao' },
  { module: 'visual-promise', input: 'visual promise' },
  { module: 'visual-promise', input: 'विजुअल प्रॉमिस' },
  { module: 'visual-promise', input: 'open visual promise' },
  { module: 'visual-promise', input: 'go to visual promise' },
  { module: 'visual-promise', input: 'visualpromise dikhao' },
  { module: 'visual-promise', input: 'design aur spec dikhao' },
  { module: 'visual-promise', input: 'spec check karo' },
  { module: 'visual-promise', input: 'collar sleeve colour spec' },
  { module: 'visual-promise', input: 'visual promise open karo' },
  { module: 'visual-promise', input: 'विज़ुअल प्रॉमिस खोलिए' },
  { module: 'visual-promise', input: 'spec pe jao' },

  // ── DisputeTwin (15) ──
  { module: 'dispute-twin', input: 'disputetwin kholiye' },
  { module: 'dispute-twin', input: 'dispute twin kholo' },
  { module: 'dispute-twin', input: 'डिस्प्यूट ट्विन dikhao' },
  { module: 'dispute-twin', input: 'disputetwin pe jao' },
  { module: 'dispute-twin', input: 'dispute twin' },
  { module: 'dispute-twin', input: 'डिस्प्यूटट्विन' },
  { module: 'dispute-twin', input: 'open dispute twin' },
  { module: 'dispute-twin', input: 'go to dispute twin' },
  { module: 'dispute-twin', input: 'dispute dikhao' },
  { module: 'dispute-twin', input: 'jhagda dikhao' },
  { module: 'dispute-twin', input: 'vivaad check karo' },
  { module: 'dispute-twin', input: 'dono versions dikhao' },
  { module: 'dispute-twin', input: 'dispute twin open karo' },
  { module: 'dispute-twin', input: 'डिस्प्यूट ट्विन खोलिए' },
  { module: 'dispute-twin', input: 'dispute twin pe chalo' },

  // ── ServiceDNA (15) ──
  { module: 'service-dna', input: 'servicedna kholiye' },
  { module: 'service-dna', input: 'service dna kholo' },
  { module: 'service-dna', input: 'सर्विस डीएनए dikhao' },
  { module: 'service-dna', input: 'servicedna pe jao' },
  { module: 'service-dna', input: 'service dna' },
  { module: 'service-dna', input: 'service d n a' },
  { module: 'service-dna', input: 'सर्विस डी एन ए' },
  { module: 'service-dna', input: 'open service dna' },
  { module: 'service-dna', input: 'go to service dna' },
  { module: 'service-dna', input: 'servicedna dikhao' },
  { module: 'service-dna', input: 'bike ki history dikhao' },
  { module: 'service-dna', input: 'asset repair history' },
  { module: 'service-dna', input: 'last service kab aayi' },
  { module: 'service-dna', input: 'service dna open karo' },
  { module: 'service-dna', input: 'सर्विस डीएनए खोलिए' },

  // ── Daily Hisaab (15) ──
  { module: 'daily-hisaab', input: 'daily hisaab kholiye' },
  { module: 'daily-hisaab', input: 'aaj ka hisaab dikhao' },
  { module: 'daily-hisaab', input: 'daily hisaab' },
  { module: 'daily-hisaab', input: 'hisaab pe jao' },
  { module: 'daily-hisaab', input: 'hisaab dikhao' },
  { module: 'daily-hisaab', input: 'hisaab kholo' },
  { module: 'daily-hisaab', input: 'open daily hisaab' },
  { module: 'daily-hisaab', input: 'go to daily hisaab' },
  { module: 'daily-hisaab', input: 'aaj ka hisaab' },
  { module: 'daily-hisaab', input: 'jama baaqi hisaab' },
  { module: 'daily-hisaab', input: 'daily hisaab open karo' },
  { module: 'daily-hisaab', input: 'हिसाब दिखाओ' },
  { module: 'daily-hisaab', input: 'आज का हिसाब' },
  { module: 'daily-hisaab', input: 'hisaab' },
  { module: 'daily-hisaab', input: 'daily hisaab khol do' },
];

console.log(`| # | Expected Module | Input | Matched Intent | Matched Module | Status |`);
console.log(`|---|---|---|---|---|---|`);

let passed = 0;
let failed = 0;

TEST_CASES.forEach((tc, idx) => {
  const result = route(tc.input);
  const isMatch = result.module === tc.module;
  const status = isMatch ? 'PASS' : 'FAIL';
  if (isMatch) passed++;
  else failed++;

  console.log(`| ${idx + 1} | ${tc.module} | "${tc.input}" | ${result.intent} | ${result.module ?? 'null'} | ${status} |`);
});

console.log(`\nTOTAL: ${TEST_CASES.length} | PASS: ${passed} | FAIL: ${failed}`);
