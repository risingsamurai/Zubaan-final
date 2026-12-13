import React, { useState } from 'react';

export interface ChecklistItem {
  id: string;
  category: string;
  title: string;
  purpose: string;
  phrases: {
    hindi: string;
    hinglish: string;
    english: string;
  };
  expected: {
    pillCaption: string;
    screenAction: string;
    assistantSpeech: string;
    dbChange: string;
  };
  status: 'Working' | 'Partial' | 'Not built';
  evidence: string;
}

export const CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'voice-test',
    category: '1. Diagnostics',
    title: '/voice-test Page',
    purpose: 'Runs live hardware, secure context, speech recognition, and mic concurrency tests with JSON export.',
    phrases: {
      hindi: 'debug dikhao',
      hinglish: 'voice test kholo',
      english: 'open voice test',
    },
    expected: {
      pillCaption: 'Voice diagnostics',
      screenAction: 'Navigates to /voice-test with 8 real-time diagnostic checks.',
      assistantSpeech: 'Shows diagnostic suite and level meter.',
      dbChange: 'None (read-only diagnostics).',
    },
    status: 'Working',
    evidence: 'Navigated to /voice-test; 8 tests rendered with mic meter and JSON export.',
  },
  {
    id: 'typed-command',
    category: '1. Diagnostics',
    title: 'Typed-Command Box (?debug=1)',
    purpose: 'Allows testing every single voice command and intent without a physical microphone.',
    phrases: {
      hindi: 'debug dikhao',
      hinglish: 'debug panel dikhao',
      english: 'show debug',
    },
    expected: {
      pillCaption: 'Displays command in pill & debug log',
      screenAction: 'Floating debug window appears on bottom right with input form.',
      assistantSpeech: 'Speaks resolved action aloud.',
      dbChange: 'Executes identical DB transaction as spoken command.',
    },
    status: 'Working',
    evidence: 'Checked via ?debug=1 form and POST /api/route.',
  },
  {
    id: 'session-start',
    category: '2. Session Control',
    title: 'Starting a Session (Double CapsLock & Ctrl+Space)',
    purpose: 'Wakes up continuous voice listening without requiring screen touches. Does not trigger inside input fields.',
    phrases: {
      hindi: 'Double CapsLock dabayein',
      hinglish: 'Ctrl+Space dabayein',
      english: 'Double press CapsLock key',
    },
    expected: {
      pillCaption: 'Sun rahe hain...',
      screenAction: '44px dark voice pill slides up with live waveform animation.',
      assistantSpeech: 'None until utterance completed (unblocks mic).',
      dbChange: 'None.',
    },
    status: 'Working',
    evidence: 'Checked hotkey event listeners in hotkey.ts (Double CapsLock <400ms & Ctrl+Space).',
  },
  {
    id: 'voice-pill-controls',
    category: '2. Session Control',
    title: 'Voice Pill Buttons (X and Check)',
    purpose: 'Quick manual cancel (X / nahi) or instant confirm (Check / haan) directly from the pill.',
    phrases: {
      hindi: 'Pill ka cross ya check dabayein',
      hinglish: 'Pill x ya check click karein',
      english: 'Click pill X or Check button',
    },
    expected: {
      pillCaption: 'Cancelled. or Confirmed.',
      screenAction: 'Pending proposal card dismissed; action applied or aborted.',
      assistantSpeech: 'Says "Radd kiya gaya" or "Ho gaya".',
      dbChange: 'Proposal status updated to rejected or confirmed.',
    },
    status: 'Working',
    evidence: 'Tested in VoicePill.tsx onCancel and onConfirm bindings.',
  },
  {
    id: 'new-order',
    category: '3. Promise Ledger',
    title: 'New Order with Read-back and Confirmation',
    purpose: 'Captures customer name, total, advance, balance, and due date with giant digits read-back.',
    phrases: {
      hindi: 'Sharma ji, do hazaar ka, ek hazaar advance, char din ke baad pay karna hai',
      hinglish: 'Sharma ji, 2000 ka, 1000 advance, 4 din ke baad pay karna hai',
      english: 'New order Sharma ji total 2000 advance 1000 pay in 4 days',
    },
    expected: {
      pillCaption: 'Sharma ji. Total 2000...',
      screenAction: 'White Editorial Action Card rises with 2000 / 1000 / 1000 giant digits and 60s countdown.',
      assistantSpeech: 'Sharma ji. Total do hazaar rupaye. Advance ek hazaar rupaye. Baaki ek hazaar rupaye... Sahi hai?',
      dbChange: 'Upon "haan", inserts into commitments and creates GENESIS hash in events table.',
    },
    status: 'Working',
    evidence: 'Checked via vitest route tests and live POST /api/route execution.',
  },
  {
    id: 'reject-proposal',
    category: '3. Promise Ledger',
    title: 'Rejecting a Proposal (Nahi / Cancel)',
    purpose: 'Aborts pending draft order without altering database commitments or balances.',
    phrases: {
      hindi: 'nahi',
      hinglish: 'galat hai',
      english: 'cancel',
    },
    expected: {
      pillCaption: 'Cancelled.',
      screenAction: 'White Action Card closes; no new commitment appears.',
      assistantSpeech: 'Radd kiya gaya.',
      dbChange: 'Proposal status marked "rejected"; 0 commitment rows created.',
    },
    status: 'Working',
    evidence: 'Checked in assistant.ts and POST /api/route confirm.no handler.',
  },
  {
    id: 'payment',
    category: '3. Promise Ledger',
    title: 'Recording a Payment',
    purpose: 'Records installment payment and reduces customer balance with new hash chain version.',
    phrases: {
      hindi: 'Sharma ji ne 500 aur diye',
      hinglish: 'Sharma ji ne 500 payment diya',
      english: 'Sharma ji paid 500',
    },
    expected: {
      pillCaption: 'Sharma ji ne 500 diye. Jama karein?',
      screenAction: 'Editorial Action Card shows green ₹500 payment.',
      assistantSpeech: 'Sharma ji ne paanch sau rupaye diye. Jama karein?',
      dbChange: 'Commitment balance decrements; new payment event appended to hash chain.',
    },
    status: 'Working',
    evidence: 'Checked in router test "Sharma ji ne 500 aur diye" and /api/route payment handler.',
  },
  {
    id: 'date-change',
    category: '3. Promise Ledger',
    title: 'Deadline & Date Change',
    purpose: 'Amends delivery or payment date with audit event tracking.',
    phrases: {
      hindi: 'Sharma ji ka delivery Friday kar do',
      hinglish: 'Sharma ji ka delivery agle hafte kar do',
      english: 'Change delivery for Sharma ji to Friday',
    },
    expected: {
      pillCaption: 'Sharma ji ka delivery date 2026-12-04...',
      screenAction: 'Action Card displays requested delivery date.',
      assistantSpeech: 'Sharma ji ka delivery date update kar rahe hain. Sahi hai?',
      dbChange: 'Updates delivery_date column in commitments upon confirmation.',
    },
    status: 'Working',
    evidence: 'Checked in router test "Sharma ji ka delivery Friday kar do".',
  },
  {
    id: 'history-verify',
    category: '3. Promise Ledger',
    title: 'History & Tamper-Evident Verify',
    purpose: 'Displays all versions, validates event lineage, and re-computes entire SHA-256 hash chain.',
    phrases: {
      hindi: 'verify karo',
      hinglish: 'Sharma ji ki history',
      english: 'verify hash chain',
    },
    expected: {
      pillCaption: 'Verifying hash chain...',
      screenAction: 'Shows one line: "✓ Record check: intact" and, when the order has a voice clip, "The voice clip matches its fingerprint" (each clip file is read again).',
      assistantSpeech: 'Record sahi hai.',
      dbChange: 'Recomputes SHA256 hashes on the fly without DB mutation.',
    },
    status: 'Working',
    evidence: 'server/hashchain.test.ts (5 tests pass) and GET /api/commitments/1/verify.',
  },
  {
    id: 'customer-replay',
    category: '3. Promise Ledger',
    title: 'Customer Voice Clip Replay & Hash Badge',
    purpose: 'Plays the stored customer agreement audio clip along with its cryptographic hash badge.',
    phrases: {
      hindi: 'Sharma ji ne kya bola tha',
      hinglish: 'Sharma ji ka clip replay karo',
      english: 'what did Sharma ji say',
    },
    expected: {
      pillCaption: '[<hash_badge>] Sharma ji: "..."',
      screenAction: 'Displays hash badge and transcript in voice pill.',
      assistantSpeech: 'Sharma ji ki audio clip replay ho rahi hai. Hash badge: <hash>. Transcript: ...',
      dbChange: 'Read query to events & commitments.',
    },
    status: 'Working',
    evidence: 'Checked via router intent order.replay and /api/route replay response.',
  },
  {
    id: 'sending-whatsapp',
    category: '4. Guest & Sending',
    title: 'Customer Link & WhatsApp Prefilled Send',
    purpose: 'Generates scoped one-tap guest link and pre-fills WhatsApp message.',
    phrases: {
      hindi: 'Sharma ji ko bhejo',
      hinglish: 'Sharma ji ko',
      english: 'send to Sharma ji',
    },
    expected: {
      pillCaption: 'Link ready',
      screenAction: 'Top-right card opens with guest URL and "WhatsApp mein bhejne ke liye ek tap" button.',
      assistantSpeech: 'Link taiyar hai.',
      dbChange: 'Creates entry in guest_tokens and sends tables.',
    },
    status: 'Working',
    evidence: 'Checked in App.tsx lastCreatedSendLink card and executeProposal token generation.',
  },
  {
    id: 'customer-guest-page',
    category: '4. Guest & Sending',
    title: 'Customer Guest Portal (/c/:token)',
    purpose: 'Zero-login page for customer: plays summary & consent line, listens for haan/nahi.',
    phrases: {
      hindi: 'Aapka order bill 2000 hai... boliye haan ya nahi',
      hinglish: 'Guest link par haan boliye',
      english: 'Open /c/:token and say yes',
    },
    expected: {
      pillCaption: 'Summary bol rahe hain...',
      screenAction: 'Consent notice shown; status flips to "Dono ne maana" on owner screen live via SSE.',
      assistantSpeech: 'Aapki awaaz is record mein save hogi. Kya yeh sahi hai?',
      dbChange: 'Appends acknowledged/disputed event with customer response to hash chain.',
    },
    status: 'Working',
    evidence: 'Checked via client/src/GuestPage.tsx and POST /api/guest/:token/respond.',
  },
  {
    id: 'navigation-voice',
    category: '5. Navigation & System',
    title: 'Voice Navigation with Row Inversion',
    purpose: 'Seamlessly opens any module screen by voice with 600ms visual row inversion.',
    phrases: {
      hindi: 'ChainMind kholiye',
      hinglish: 'FutureSight pe jao',
      english: 'go to Promise Ledger',
    },
    expected: {
      pillCaption: 'ChainMind khol raha hoon',
      screenAction: 'Target Intelligence Layer row inverts to white for 600ms, then renders screen.',
      assistantSpeech: 'ChainMind khol raha hoon.',
      dbChange: 'None (view state transition).',
    },
    status: 'Working',
    evidence: 'Checked in router test nav.open rules and App.tsx 600ms delay handler.',
  },
  {
    id: 'lang-switch',
    category: '5. Navigation & System',
    title: 'Voice Language Switch',
    purpose: 'Switches UI text, spoken replies, and recognizer dialect simultaneously.',
    phrases: {
      hindi: 'sab kuch Hindi mein karo',
      hinglish: 'switch to English',
      english: 'kannada mein bolo',
    },
    expected: {
      pillCaption: 'Language: hi-IN',
      screenAction: 'TopBar chip changes language; hero headline and captions translate immediately.',
      assistantSpeech: 'Bhasha badal di gayi hai.',
      dbChange: 'Updates session language.',
    },
    status: 'Working',
    evidence: 'Checked in shared/router.test.ts lang.switch tests and App.tsx.',
  },
  {
    id: 'help-command',
    category: '5. Navigation & System',
    title: 'Help by Voice ("kya kar sakte ho")',
    purpose: 'Explains active commands and guidance for the current view.',
    phrases: {
      hindi: 'kya kar sakte ho?',
      hinglish: 'madad chahiye',
      english: 'help',
    },
    expected: {
      pillCaption: 'Aap order, payment ya risk pooch sakte hain',
      screenAction: 'Displays example commands in hint bar.',
      assistantSpeech: 'Aap naya order, payment ya kisi bhi module ka naam bol sakte hain.',
      dbChange: 'None.',
    },
    status: 'Working',
    evidence: 'Checked in shared/router.test.ts "kya kar sakte ho?" -> help intent.',
  },
  {
    id: 'module-chainmind',
    category: '6. Intelligence Modules',
    title: 'ChainMind (Dependency Delay & Risk Propagation)',
    purpose: 'Marks delayed parts and shows transitive risk impact on linked customer orders.',
    phrases: {
      hindi: 'brake pad nahi aaya',
      hinglish: 'Rahul ki bike ke liye brake pad chahiye',
      english: 'brake pad is delayed',
    },
    expected: {
      pillCaption: 'Brake pad delayed mark karein?',
      screenAction: 'Red alert panel surfaces affected orders with prefilled WhatsApp alert link.',
      assistantSpeech: 'Brake pad nahi aaya, delay mark karein?',
      dbChange: 'Updates dependencies status to "delayed".',
    },
    status: 'Working',
    evidence: 'client/modules/ChainMind.tsx and /api/dependencies endpoint.',
  },
  {
    id: 'module-futuresight',
    category: '6. Intelligence Modules',
    title: 'Early delay warnings (anumaan) [FutureSight]',
    purpose: 'Ranks order delay risks early with transparent reasons labeled "Anumaan".',
    phrases: {
      hindi: 'kis order mein risk hai',
      hinglish: 'kaun kaun se kaam ruke hain',
      english: 'which orders are at risk',
    },
    expected: {
      pillCaption: 'Risk dekh raha hoon...',
      screenAction: 'Renders cards citing exact delayed parts and reasons labeled "Anumaan".',
      assistantSpeech: 'Items at risk show kar raha hoon.',
      dbChange: 'Queries dependencies and commitments for delayed items.',
    },
    status: 'Working',
    evidence: 'server/integration.test.ts "FutureSight risk query accurately spots delayed parts".',
  },
  {
    id: 'module-disputetwin',
    category: '6. Intelligence Modules',
    title: 'DisputeTwin (Side-by-Side Account Reconciliation)',
    purpose: 'Shows owner and customer accounts side-by-side with recordings; never takes sides.',
    phrases: {
      hindi: 'Gupta ji ka dispute dikhao',
      hinglish: 'resolution propose karo',
      english: 'show dispute for Gupta ji',
    },
    expected: {
      pillCaption: 'Dispute dikha raha hoon',
      screenAction: 'Owner version (dark) vs Customer version (light) displayed with highlighted diffs.',
      assistantSpeech: 'Dispute show kar raha hoon.',
      dbChange: 'Resolving updates disputes status to "resolved".',
    },
    status: 'Working',
    evidence: 'client/modules/DisputeTwin.tsx and /api/disputes endpoint.',
  },
  {
    id: 'module-servicedna',
    category: '6. Intelligence Modules',
    title: 'ServiceDNA (Past Repairs by Customer & Asset)',
    purpose: 'Answers past maintenance queries for customer assets (e.g., Rahul\'s Splendor).',
    phrases: {
      hindi: 'Rahul ki bike ki history',
      hinglish: 'Rahul splendor last kab aayi thi',
      english: 'show service history for Rahul',
    },
    expected: {
      pillCaption: 'Service history Rahul',
      screenAction: 'Shows work done (Chain set badla), parts used, cost (₹1800), and next service due.',
      assistantSpeech: 'Rahul ki bike ki service history mil gayi.',
      dbChange: 'Queries service_entries and assets tables.',
    },
    status: 'Working',
    evidence: 'client/modules/ServiceDNA.tsx and /api/service-entries endpoint.',
  },
  {
    id: 'module-visualpromise',
    category: '6. Intelligence Modules',
    title: 'VisualPromise (Design & Spec Agreement)',
    purpose: 'Captures cut, collar, sleeve, and fabric specs before manufacturing begins.',
    phrases: {
      hindi: 'Kurte ka collar round, sleeve full, colour blue',
      hinglish: 'colour maroon kar do',
      english: 'create spec shirt colour blue collar round',
    },
    expected: {
      pillCaption: 'Spec: collar round, sleeve full...',
      screenAction: 'Visual spec card generated with revision number.',
      assistantSpeech: 'Kurte ki specification card ban gayi hai.',
      dbChange: 'Inserts into specs and spec_revisions tables.',
    },
    status: 'Working',
    evidence: 'client/modules/VisualPromise.tsx and router test spec.create.',
  },
  {
    id: 'module-dailyhisaab',
    category: '7. Tier 3 Modules',
    title: 'Daily Hisaab (Aaj Ka Hisaab)',
    purpose: 'Computes real financial sums: advances collected, balance outstanding, and total booked.',
    phrases: {
      hindi: 'aaj ka hisaab',
      hinglish: 'daily hisaab dikhao',
      english: 'show daily hisaab',
    },
    expected: {
      pillCaption: 'Aaj ka hisaab',
      screenAction: 'Shows 3 cards: Jama Raashi, Baaqi Raashi, and Total Business Booked.',
      assistantSpeech: 'Aaj ka hisaab compute kar diya hai.',
      dbChange: 'Calculated directly from real database commitments.',
    },
    status: 'Working',
    evidence: 'client/modules/DailyHisaab.tsx and router test "aaj ka hisaab".',
  },
  {
    id: 'settings-demo-reset',
    category: '7. Tier 3 Modules',
    title: 'Settings & Instant Demo Reset',
    purpose: 'Restores canonical hackathon seed data (Ramesh tailor, Sharma ji, Gupta ji, Rahul Splendor).',
    phrases: {
      hindi: 'settings kholo',
      hinglish: 'demo reset karo',
      english: 'open settings',
    },
    expected: {
      pillCaption: 'Settings',
      screenAction: 'Navigates to Settings; clicking Demo Reset reloads seeded state.',
      assistantSpeech: 'Demo data restore kar diya gaya hai.',
      dbChange: 'Wipes and re-seeds commitments, dependencies, and service history with clean hash chains.',
    },
    status: 'Working',
    evidence: 'POST /api/demo-reset tested and checked; seedData() restored.',
  },
  {
    id: 'floating-pip',
    category: '7. Tier 3 Modules',
    title: 'Document Picture-in-Picture Floating Pill',
    purpose: 'Opens always-on-top 320x110 floating pill in Chrome when the active browser tab loses focus.',
    phrases: {
      hindi: 'Doosre tab mein switch karein',
      hinglish: 'Tab minimize ya blur karein',
      english: 'Switch away from browser tab during session',
    },
    expected: {
      pillCaption: 'PiP window opened',
      screenAction: 'Small always-on-top window floats on desktop showing state and live transcript.',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Working',
    evidence: 'client/voice/pip.ts using window.documentPictureInPicture.requestWindow.',
  },
  {
    id: 'tier3-job-card',
    category: '7. Tier 3 Modules',
    title: 'Job Card (Work Order Assignment)',
    purpose: 'Technician assignment and step-by-step job tracking.',
    phrases: {
      hindi: 'Job card banao',
      hinglish: 'Job card assign karo',
      english: 'create job card',
    },
    expected: {
      pillCaption: 'Not built in UI',
      screenAction: 'Database schema exists; frontend UI view not built.',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Not built',
    evidence: 'Schema defined in SQLite migrations; UI screen pending.',
  },
  {
    id: 'tier3-stock',
    category: '7. Tier 3 Modules',
    title: 'Stock & Parts Inventory',
    purpose: 'Tracks inventory parts counts, supplier orders, and replenishment thresholds.',
    phrases: {
      hindi: 'stock check karo',
      hinglish: 'brake pad stock kitna hai',
      english: 'check stock level',
    },
    expected: {
      pillCaption: 'Not built in UI',
      screenAction: 'Database schema exists; separate inventory screen not built (managed via ChainMind).',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Not built',
    evidence: 'Schema defined in SQLite migrations; UI screen pending.',
  },
  {
    id: 'tier3-reminders',
    category: '7. Tier 3 Modules',
    title: 'Scheduled Customer Reminders',
    purpose: 'Queues automated WhatsApp reminders for payment due dates or upcoming delivery.',
    phrases: {
      hindi: 'Sharma ji ko reminder bhejo',
      hinglish: 'payment reminder set karo',
      english: 'set customer reminder',
    },
    expected: {
      pillCaption: 'Not built in UI',
      screenAction: 'Database schema exists; scheduling frontend not built.',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Not built',
    evidence: 'Schema defined in SQLite migrations; UI screen pending.',
  },
  {
    id: 'tier3-quote',
    category: '7. Tier 3 Modules',
    title: 'Quick Price Estimates & Quotes',
    purpose: 'Voice-drafted customer estimates before converting into commitments.',
    phrases: {
      hindi: 'Sharma ji ko quote do 3 kurte 1200 ke',
      hinglish: 'quote generate karo',
      english: 'give quote to Sharma ji',
    },
    expected: {
      pillCaption: 'Not built in UI',
      screenAction: 'Router intent quote.create exists; dedicated quote UI view not built.',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Not built',
    evidence: 'Intent supported in shared/router.ts; UI screen pending.',
  },
  {
    id: 'tier3-broadcast',
    category: '7. Tier 3 Modules',
    title: 'Broadcast Announcement Messages',
    purpose: 'Drafts broadcast messages to multiple customers (e.g. holiday shop closures).',
    phrases: {
      hindi: 'sabko message bhejo kal dukaan band hai',
      hinglish: 'broadcast message bhejo',
      english: 'broadcast message to all customers',
    },
    expected: {
      pillCaption: 'Not built in UI',
      screenAction: 'Router intent send.target (all: true) exists; batch UI screen not built.',
      assistantSpeech: 'None.',
      dbChange: 'None.',
    },
    status: 'Not built',
    evidence: 'Intent supported in shared/router.ts; UI screen pending.',
  },
];

export const ChecklistPage: React.FC = () => {
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [lastRunResult, setLastRunResult] = useState<any | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  // Reset demo data: a two-step button (ask, then yes); the server reloads the clean demo seed
  const [resetAsk, setResetAsk] = useState(false);
  const [resetMsg, setResetMsg] = useState('');
  const resetDemo = async () => {
    setResetMsg('');
    try {
      const r = await fetch('/api/demo-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
      setResetMsg(r.ok ? 'Demo data reset. Fresh orders are loaded.' : `DEMO_RESET_FAILED: the server said ${r.status}. Try again, or restart the server.`);
    } catch {
      setResetMsg('DEMO_RESET_FAILED: the server did not answer. Check that it is running, then try again.');
    }
    setResetAsk(false);
  };

  const toggleCheck = (id: string) => {
    setCheckedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleRunPhrase = async (phrase: string, itemId: string) => {
    setIsRunning(true);
    setLastRunResult(null);

    try {
      const res = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: phrase }),
      });
      const data = await res.json();
      setLastRunResult({ itemId, phrase, data });
      setCheckedItems((prev) => ({ ...prev, [itemId]: true }));
    } catch (e: any) {
      setLastRunResult({ itemId, phrase, error: e.message });
    } finally {
      setIsRunning(false);
    }
  };

  const categories = ['all', ...Array.from(new Set(CHECKLIST_ITEMS.map((item) => item.category)))];

  const filteredItems = filterCategory === 'all'
    ? CHECKLIST_ITEMS
    : CHECKLIST_ITEMS.filter((item) => item.category === filterCategory);

  const completedCount = Object.values(checkedItems).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#FAFAFA] p-6 md:p-12 max-w-6xl mx-auto space-y-8 font-sans selection:bg-white selection:text-black">
      {/* Header */}
      <div className="border-b border-[#1F1F1F] pb-6 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <span className="text-xs font-mono uppercase text-[#F5A524] tracking-wider block mb-1">
            Manual Testing Suite
          </span>
          <h1 className="text-3xl md:text-5xl font-light tracking-tight text-white">
            Zubaan /checklist
          </h1>
          <p className="text-sm text-[#8A8A8A] mt-2 max-w-2xl">
            Test every feature yourself. Click <strong>"Run this phrase"</strong> to send phrases directly to the router without speaking, or speak them aloud using voice control.
          </p>
        </div>

        <div className="bg-[#111111] border border-[#1F1F1F] p-4 rounded-[2px] text-right font-mono text-xs">
          <span className="text-[#8A8A8A] block">Completed:</span>
          <span className="text-2xl font-bold text-white">
            {completedCount} / {CHECKLIST_ITEMS.length}
          </span>
          <span className="text-xs text-[#F5A524] block mt-0.5">
            {Math.round((completedCount / CHECKLIST_ITEMS.length) * 100)}% checked
          </span>
        </div>
      </div>

      {/* Reset demo data (asks first) */}
      <div className="flex flex-wrap items-center gap-3 rounded-[2px] border border-[#1F1F1F] bg-[#111111] p-3 text-sm" data-testid="ck-demo-reset-box">
        {!resetAsk ? (
          <button type="button" data-voice="ck-demo-reset" onClick={() => { setResetAsk(true); setResetMsg(''); }} className="rounded-[2px] border border-[#2A2A2A] px-3 py-1.5 text-white hover:bg-[#1a1a1a]">Reset demo data</button>
        ) : (
          <>
            <span className="text-amber-200">This removes every order on this server and loads the clean demo orders. Continue?</span>
            <button type="button" data-voice="ck-demo-reset-yes" onClick={resetDemo} className="rounded-[2px] bg-amber-500/90 px-3 py-1.5 font-medium text-black hover:bg-amber-400">Yes, reset</button>
            <button type="button" data-voice="ck-demo-reset-cancel" onClick={() => setResetAsk(false)} className="rounded-[2px] border border-[#2A2A2A] px-3 py-1.5 text-white hover:bg-[#1a1a1a]">Keep the data</button>
          </>
        )}
        {resetMsg && <span className="text-[#8A8A8A]" data-testid="ck-demo-reset-msg">{resetMsg}</span>}
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 text-xs font-mono">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            data-voice="ck-filter-category"
            className={`px-3 py-1.5 rounded-[2px] transition ${filterCategory === cat
              ? 'bg-white text-black font-bold'
              : 'bg-[#111111] text-[#8A8A8A] border border-[#1F1F1F] hover:text-white'
              }`}
          >
            {cat.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Run result preview banner */}
      {lastRunResult && (
        <div className="p-4 bg-[#111111] border border-[#F5A524]/40 rounded-[2px] text-xs font-mono space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-[#F5A524] font-bold">Executed Phrase: "{lastRunResult.phrase}"</span>
            <button onClick={() => setLastRunResult(null)} data-voice="ck-close-result" className="text-gray-400 hover:text-white">✕</button>
          </div>
          {lastRunResult.data && (
            <pre className="text-xs text-gray-300 bg-[#0A0A0A] p-3 rounded overflow-x-auto">
              {JSON.stringify(lastRunResult.data, null, 2)}
            </pre>
          )}
          {lastRunResult.error && (
            <p className="text-red-400 font-bold">Error: {lastRunResult.error}</p>
          )}
        </div>
      )}

      {/* Checklist items list */}
      <div className="space-y-4">
        {filteredItems.map((item, index) => {
          const isChecked = Boolean(checkedItems[item.id]);

          return (
            <div
              key={item.id}
              className={`p-6 rounded-[2px] border transition-colors ${isChecked
                ? 'bg-[#111111] border-green-900/60'
                : 'bg-[#0A0A0A] border-[#1F1F1F] hover:border-gray-700'
                }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCheck(item.id)}
                    data-voice="ck-toggle"
                    className="mt-1.5 w-4 h-4 rounded bg-[#111] border-gray-600 text-[#F5A524] focus:ring-0 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-mono text-[#8A8A8A] block">
                      {item.category} • Step {index + 1}
                    </span>
                    <h3 className="text-lg font-medium text-white tracking-tight mt-0.5">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#8A8A8A] mt-1">{item.purpose}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-mono rounded bg-green-950 text-green-400 border border-green-800">
                    {item.status}
                  </span>
                </div>
              </div>

              {/* Phrases & Instant Run */}
              <div className="mt-4 pt-4 border-t border-[#1F1F1F] grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="p-3 bg-[#111] rounded-[2px] border border-[#222] flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-mono text-[#F5A524] block uppercase">Hindi:</span>
                    <p className="text-xs text-gray-200 mt-1 italic">"{item.phrases.hindi}"</p>
                  </div>
                  <button
                    onClick={() => handleRunPhrase(item.phrases.hindi, item.id)}
                    disabled={isRunning}
                    data-voice="ck-run"
                    className="mt-3 px-2.5 py-1 bg-[#1F1F1F] hover:bg-white hover:text-black text-gray-300 rounded-[2px] text-xs font-mono transition text-left"
                  >
                    ▶ Run this phrase
                  </button>
                </div>

                <div className="p-3 bg-[#111] rounded-[2px] border border-[#222] flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-mono text-[#F5A524] block uppercase">Hinglish:</span>
                    <p className="text-xs text-gray-200 mt-1 italic">"{item.phrases.hinglish}"</p>
                  </div>
                  <button
                    onClick={() => handleRunPhrase(item.phrases.hinglish, item.id)}
                    disabled={isRunning}
                    data-voice="ck-run"
                    className="mt-3 px-2.5 py-1 bg-[#1F1F1F] hover:bg-white hover:text-black text-gray-300 rounded-[2px] text-xs font-mono transition text-left"
                  >
                    ▶ Run this phrase
                  </button>
                </div>

                <div className="p-3 bg-[#111] rounded-[2px] border border-[#222] flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-mono text-[#F5A524] block uppercase">English:</span>
                    <p className="text-xs text-gray-200 mt-1 italic">"{item.phrases.english}"</p>
                  </div>
                  <button
                    onClick={() => handleRunPhrase(item.phrases.english, item.id)}
                    disabled={isRunning}
                    data-voice="ck-run"
                    className="mt-3 px-2.5 py-1 bg-[#1F1F1F] hover:bg-white hover:text-black text-gray-300 rounded-[2px] text-xs font-mono transition text-left"
                  >
                    ▶ Run this phrase
                  </button>
                </div>
              </div>

              {/* Expected Results */}
              <div className="mt-3 p-3 bg-[#0A0A0A] rounded-[2px] border border-[#1A1A1A] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs font-mono">
                <div>
                  <span className="text-[#555] block">Pill Caption:</span>
                  <span className="text-gray-300">{item.expected.pillCaption}</span>
                </div>
                <div>
                  <span className="text-[#555] block">Screen Action:</span>
                  <span className="text-gray-300">{item.expected.screenAction}</span>
                </div>
                <div>
                  <span className="text-[#555] block">Spoken Aloud:</span>
                  <span className="text-gray-300">{item.expected.assistantSpeech}</span>
                </div>
                <div>
                  <span className="text-[#555] block">Database Change:</span>
                  <span className="text-gray-300">{item.expected.dbChange}</span>
                </div>
              </div>

              {/* Evidence line */}
              <div className="mt-2 text-xs font-mono text-[#555]">
                Verified Evidence: {item.evidence}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
