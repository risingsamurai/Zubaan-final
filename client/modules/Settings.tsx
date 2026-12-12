import React, { useEffect, useState } from 'react';
import { getAllLanguages, brainUi, type LanguageInfo } from '@zubaan/shared';
import { checkSupportedVoices, type VoiceCheckResult, Speaker, getVoicePref, setVoicePref, type VoicePref } from '../voice/speaker.js';
import { tx } from '@zubaan/shared';
import { PhoneContacts } from './PhoneContacts.js';
import { PanchPolicySettings } from '../ui/PanchOverlay.js';

export const Settings: React.FC<{ language?: string }> = ({ language: uiLang = 'hi-IN' }) => {
  const [config, setConfig] = useState<any>({});
  const [silenceTimeout, setSilenceTimeout] = useState('1200');
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  const [brainMode, setBrainMode] = useState<string>('classic');
  const [saveStatus, setSaveStatus] = useState('');
  const [showMatrix, setShowMatrix] = useState(false);
  const [testAiLoading, setTestAiLoading] = useState(false);
  const [testAiResult, setTestAiResult] = useState<{
    status: 'pass' | 'fail';
    latencyMs: number;
    plan?: any;
    error?: string;
  } | null>(null);

  // Demo data state
  const [demoPreview, setDemoPreview] = useState<{
    orders: number;
    events: number;
    recordings: number;
    disputes: number;
    dependencies: number;
    specs: number;
    service_entries: number;
    total: number;
  } | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearLoading, setClearLoading] = useState(false);
  const [clearStatus, setClearStatus] = useState('');
  const [seedLoading, setSeedLoading] = useState(false);
  const [seedStatus, setSeedStatus] = useState('');

  // Voice check state
  const [deviceVoices, setDeviceVoices] = useState<VoiceCheckResult[]>([]);
  const [voiceTestFeedback, setVoiceTestFeedback] = useState<string>('');
  const [voicePref, setVoicePrefState] = useState<VoicePref>(getVoicePref());
  const chooseVoice = (pref: VoicePref) => {
    setVoicePref(pref);
    setVoicePrefState(pref);
    handleTestVoice(uiLang);
  };

  const updateVoices = () => {
    setDeviceVoices(checkSupportedVoices());
  };

  const handleTestVoice = (code: string) => {
    const speaker = new Speaker(code);
    let sampleText = 'नमस्ते, यह परीक्षण है';
    if (code.startsWith('kn')) sampleText = 'ನಮಸ್ಕಾರ, ಧ್ವನಿ ಪರೀಕ್ಷೆ';
    else if (code.startsWith('mr')) sampleText = 'नमस्कार, आवाज चाचणी';
    else if (code.startsWith('en')) sampleText = 'Hello, voice testing';

    setVoiceTestFeedback(`Testing ${code}: "${sampleText}"`);
    speaker.speak(sampleText).then(() => {
      setTimeout(() => setVoiceTestFeedback(''), 4000);
    });
  };

  const runTestAi = async () => {
    setTestAiLoading(true);
    setTestAiResult(null);
    const start = Date.now();
    try {
      const res = await fetch('/api/brain/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Sharma ji ka 5000 ka order kal tak',
          mode: 'ai',
        }),
      });
      const data = await res.json();
      const duration = Date.now() - start;
      if (res.ok && data.mode === 'ai' && data.plan) {
        setTestAiResult({
          status: 'pass',
          latencyMs: data.telemetry?.latency_ms ?? duration,
          plan: data.plan,
        });
      } else {
        setTestAiResult({
          status: 'fail',
          latencyMs: duration,
          error: data.reason || 'Failed to generate AI plan',
        });
      }
    } catch (err: any) {
      setTestAiResult({
        status: 'fail',
        latencyMs: Date.now() - start,
        error: err.message,
      });
    } finally {
      setTestAiLoading(false);
    }
  };

  const languages: LanguageInfo[] = getAllLanguages();

  const fetchDemoPreview = () => {
    fetch('/api/demo-data/preview')
      .then((r) => r.json())
      .then((p) => setDemoPreview(p))
      .catch(() => {});
  };

  useEffect(() => {
    fetchDemoPreview();
    updateVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
    fetch('/api/config')
      .then((r) => r.json())
      .then((c) => {
        setConfig(c);
        if (c.public_base_url) setPublicBaseUrl(c.public_base_url);
        if (c.brain_mode) setBrainMode(c.brain_mode);
      })
      .catch(() => {});
  }, []);

  const handleSavePublicUrl = () => {
    fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ public_base_url: publicBaseUrl }),
    })
      .then((r) => r.json())
      .then((c) => {
        setConfig(c);
        setSaveStatus('Saved!');
        setTimeout(() => setSaveStatus(''), 2000);
      });
  };

  const handleBrainModeChange = (mode: string) => {
    setBrainMode(mode);
    fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brain_mode: mode }),
    })
      .then((r) => r.json())
      .then((c) => {
        setConfig(c);
      })
      .catch(() => {});
  };

  const handleConfirmClear = async () => {
    setClearLoading(true);
    setClearStatus('');
    try {
      const res = await fetch('/api/demo-data/clear', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setClearStatus(`Safalta! Database backup: ${data.backup}. ${data.deleted?.total ?? 0} records hataye gaye.`);
        setShowClearConfirm(false);
        fetchDemoPreview();
      } else {
        setClearStatus(`Error: ${data.error || 'Clear failed'}`);
      }
    } catch (err: any) {
      setClearStatus(`Error: ${err.message}`);
    } finally {
      setClearLoading(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeedLoading(true);
    setSeedStatus('');
    try {
      const res = await fetch('/api/demo-data/seed', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setSeedStatus('Demo data safalta se load ho gaya.');
        fetchDemoPreview();
      } else {
        setSeedStatus(`Error: ${data.error || 'Seed failed'}`);
      }
    } catch (err: any) {
      setSeedStatus(`Error: ${err.message}`);
    } finally {
      setSeedLoading(false);
    }
  };

  const handleDemoReset = () => {
    fetch('/api/demo-reset', { method: 'POST' }).then(() => {
      alert('Demo data restored successfully.');
      window.location.reload();
    });
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-xs">
      <div className="bg-[#141414] border border-[#262626] p-5 rounded-xl">
        <h2 className="text-xl font-light text-white tracking-tight">{tx("Settings & AI Brain Configuration")}</h2>
        <p className="text-gray-400 mt-1">
          {tx("Zubaan dual-brain controller (LLM AI Mode / Zero-network Classic Mode) aur provider settings.")}
        </p>
      </div>

      <div className="bg-[#141414] border border-[#262626] rounded-xl p-5 space-y-4">
        {/* Brain Mode Selection */}
        <div className="py-2 border-b border-[#262626] space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-gray-200 font-medium text-sm">{tx("Controller Brain Mode:")}</span>
            <select
              value={brainMode}
              onChange={(e) => handleBrainModeChange(e.target.value)}
              data-voice="st-brain-mode"
              className="bg-[#1c1c1c] border border-[#333] px-3 py-1.5 rounded text-white font-mono text-xs focus:outline-none"
            >
              <option value="gemini">{brainUi(uiLang, 'modeGemini')}</option>
              <option value="classic">{brainUi(uiLang, 'modeClassic')}</option>
              <option value="auto">{brainUi(uiLang, 'modeAuto')}</option>
              <option value="ai">{brainUi(uiLang, 'modeAi')}</option>
            </select>
          </div>
          <p className="text-gray-400 text-xs">{brainUi(uiLang, 'modeHelp')}</p>
          {brainMode === 'gemini' && config.has_gemini_key === false && (
            <p className="text-amber-400 text-xs">{brainUi(uiLang, 'geminiKeyMissing')}</p>
          )}
        </div>

        {/* LLM Status (Never exposes actual key) */}
        <div className="flex justify-between items-center py-2 border-b border-[#262626]">
          <span className="text-gray-300 font-medium">{tx("LLM Provider Status:")}</span>
          <div className="flex items-center gap-2">
            <span className="text-gray-400 font-mono text-xs">
              {config.has_llm_key
                ? `Provider: ${config.llm_provider || 'openai'} (${config.llm_model || 'gpt-4o-mini'})`
                : 'Provider: Classic (Rule-based)'}
            </span>
            <span className={`px-2.5 py-0.5 rounded font-mono text-xs ${config.has_llm_key ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-amber-950 text-amber-400 border border-amber-800'}`}>
              {config.has_llm_key ? tx('Key lagi hai') : tx('Key nahi lagi')}
            </span>
          </div>
        </div>

        {/* Test AI Controller (Section 10) */}
        <div className="py-2.5 border-b border-[#262626] space-y-2">
          <div className="flex justify-between items-center">
            <div>
              <span className="text-gray-300 font-medium">{tx("Test AI Brain:")}</span>
              <p className="text-gray-500 text-xs mt-0.5">
                {tx("Sharma ji ka 5000 ka order test karein (secrets never exposed).")}
              </p>
            </div>
            <button
              onClick={runTestAi}
              disabled={testAiLoading}
              data-voice="st-test-ai"
              className="px-3 py-1.5 bg-blue-900/40 hover:bg-blue-800/60 border border-blue-700 text-blue-200 rounded font-mono text-xs transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {testAiLoading ? 'Testing...' : 'Test AI'}
            </button>
          </div>
          {testAiResult && (
            <div className="p-3 bg-[#18181b] border border-[#27272a] rounded text-xs font-mono space-y-2 mt-2">
              <div className="flex justify-between items-center">
                <span className={`px-2 py-0.5 rounded font-bold ${testAiResult.status === 'pass' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-red-950 text-red-400 border border-red-800'}`}>
                  {testAiResult.status === 'pass' ? '✓ PASS' : '✗ FAIL'}
                </span>
                <span className="text-zinc-400">{testAiResult.latencyMs}ms</span>
              </div>
              {testAiResult.error && (
                <div className="text-red-400">{testAiResult.error}</div>
              )}
              {testAiResult.plan && (
                <pre className="bg-zinc-950 p-2 rounded text-zinc-300 overflow-x-auto text-xs">
                  {JSON.stringify(testAiResult.plan, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* Speech Providers */}
        <div className="flex justify-between items-center py-2 border-b border-[#262626]">
          <span className="text-gray-300 font-medium">{tx("Active Speech Provider:")}</span>
          <span className="font-mono text-white bg-[#1c1c1c] border border-[#2e2e2e] px-2.5 py-1 rounded">
            {config.speech_provider || 'Browser Web Speech'}
          </span>
        </div>

        <div className="flex justify-between items-center py-2 border-b border-[#262626]">
          <span className="text-gray-300 font-medium">{tx("Sarvam AI Speech Integration:")}</span>
          <span className={config.has_sarvam ? 'text-emerald-400 font-mono text-xs' : 'text-gray-500 font-mono text-xs'}>
            {config.has_sarvam ? 'Key Detected' : 'No Key (Browser Fallback Active)'}
          </span>
        </div>

        <div className="flex justify-between items-center py-2 border-b border-[#262626]">
          <span className="text-gray-300 font-medium">{tx("Wispr Flow API Integration:")}</span>
          <span className={config.has_wispr ? 'text-emerald-400 font-mono text-xs' : 'text-gray-500 font-mono text-xs'}>
            {config.has_wispr ? 'Key Detected' : 'No Key (Browser Fallback Active)'}
          </span>
        </div>

        {/* PUBLIC_BASE_URL */}
        <div className="py-2 border-b border-[#262626] space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-gray-300 font-medium">{tx("PUBLIC_BASE_URL (Guest & WhatsApp links):")}</span>
            {saveStatus && <span className="text-emerald-400 font-bold">{saveStatus}</span>}
          </div>
          <p className="text-gray-400 text-xs">
            {tx("Agar localhost par chal raha hai to phone se kholne ke liye apna Cloudflare tunnel URL ya domain set karein.")}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
              data-voice="st-input-url"
              placeholder={tx("e.g. https://xyz.trycloudflare.com")}
              className="bg-[#181818] border border-[#2e2e2e] px-3 py-1.5 rounded text-white flex-1 font-mono text-xs focus:outline-none"
            />
            <button
              onClick={handleSavePublicUrl}
              data-voice="st-url"
              className="px-3 py-1.5 bg-white text-black font-medium rounded hover:bg-gray-200 transition"
            >
              {tx("Save URL")}
            </button>
          </div>
        </div>

        {/* Silence threshold */}
        <div className="flex justify-between items-center py-2 border-b border-[#262626]">
          <span className="text-gray-300 font-medium">{tx('Command khatam hone se pehle chuppi:')}</span>
          <select
            value={silenceTimeout}
            onChange={(e) => setSilenceTimeout(e.target.value)}
            data-voice="st-silence"
            className="bg-[#1c1c1c] border border-[#2e2e2e] px-2 py-1 rounded text-white font-mono"
          >
            <option value="800">{tx("800ms (Tez - Fast speech)")}</option>
            <option value="1200">{tx("1200ms (Standard default)")}</option>
            <option value="1800">{tx("1800ms (Araam se - Deliberate speech)")}</option>
          </select>
        </div>

        {/* Demo Data Management: Purana demo data hatao & Seed */}
        <div className="py-3 border-b border-[#262626] space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-gray-200 font-medium text-sm block">{tx("Data Management & Clean Start:")}</span>
              <span className="text-gray-400 text-xs">
                {tx("Purana demo data hatakar fresh start karein ya dubara demo data load karein.")}
              </span>
              {demoPreview && (
                <div className="mt-2 text-xs text-gray-400 font-mono flex flex-wrap gap-x-4 gap-y-1">
                  <span>{tx("Orders:")}{' '}<b className="text-white">{demoPreview.orders}</b></span>
                  <span>{tx("Events:")}{' '}<b className="text-white">{demoPreview.events}</b></span>
                  <span>{tx("Recordings:")}{' '}<b className="text-white">{demoPreview.recordings}</b></span>
                  <span>{tx("Disputes:")}{' '}<b className="text-white">{demoPreview.disputes}</b></span>
                  <span>{tx("Dependencies:")}{' '}<b className="text-white">{demoPreview.dependencies}</b></span>
                  <span>{tx("Specs:")}{' '}<b className="text-white">{demoPreview.specs}</b></span>
                  <span>{tx("Service:")}{' '}<b className="text-white">{demoPreview.service_entries}</b></span>
                  <span>{tx("Total:")}{' '}<b className="text-emerald-400">{demoPreview.total}</b></span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  fetchDemoPreview();
                  setShowClearConfirm(true);
                }}
                data-voice="st-clear-demo"
                className="px-3 py-1.5 bg-red-900/60 hover:bg-red-800 text-red-200 border border-red-700/60 rounded font-medium transition text-xs"
              >
                {tx("Purana demo data hatao")}
              </button>
              <button
                onClick={handleSeedDemo}
                disabled={seedLoading}
                data-voice="st-seed-demo"
                className="px-3 py-1.5 bg-[#1c1c1c] hover:bg-[#282828] text-gray-200 border border-[#333] rounded font-medium transition text-xs"
              >
                {seedLoading ? 'Loading...' : 'Load demo data'}
              </button>
            </div>
          </div>

          {clearStatus && (
            <div className="p-2.5 bg-[#1a1a1a] border border-[#333] rounded text-xs text-emerald-400 font-mono">
              {clearStatus}
            </div>
          )}
          {seedStatus && (
            <div className="p-2.5 bg-[#1a1a1a] border border-[#333] rounded text-xs text-emerald-400 font-mono">
              {seedStatus}
            </div>
          )}

          {showClearConfirm && (
            <div className="p-4 bg-red-950/40 border border-red-800/80 rounded-lg space-y-3">
              <div className="text-red-200 font-medium text-xs">
                {tx("Pushti karein: Kya aap sach mein data hatana chahte hain?")}
              </div>
              <p className="text-gray-300 text-xs">
                {tx("Pehle poore database ka ek backup copy banaya jayega (")}<code className="text-white">data/zubaan.db.backup-*</code>{tx("). Iske baad")}{' '}{demoPreview?.total ?? 0} records (orders, events, recordings, disputes, dependencies, specs, service entries) hataye jayenge.
                Schema aur owner surakshit rahenge. Naye orders ke hash chains fresh shuru honge.
              </p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={handleConfirmClear}
                  disabled={clearLoading}
                  data-voice="st-confirm-clear"
                  className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded font-medium text-xs transition"
                >
                  {clearLoading ? 'Backup & Clearing...' : 'Haan, Backup Banakar Hatao'}
                </button>
                <button
                  onClick={() => setShowClearConfirm(false)}
                  data-voice="st-cancel-clear"
                  className="px-3.5 py-1.5 bg-[#222] hover:bg-[#333] text-gray-300 rounded font-medium text-xs transition"
                >
                  {tx("Radd Karo")}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Voice selector: browser female voice (default) or Gemini "Leda" through the server */}
        <div className="py-3 border-b border-[#262626] space-y-2" data-testid="st-voice-selector">
          <span className="text-gray-200 font-medium text-sm block">{tx("Awaaz (Voice):")}</span>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => chooseVoice('browser')}
              data-voice="st-voice-browser"
              aria-pressed={voicePref === 'browser'}
              className={`px-3 py-1.5 rounded text-xs border transition ${voicePref === 'browser' ? 'bg-white text-black border-white' : 'bg-[#222] text-gray-200 border-[#444] hover:bg-[#333]'}`}
            >
              {tx("Browser awaaz (ladki ki, device par)")}
            </button>
            <button
              onClick={() => chooseVoice('gemini')}
              data-voice="st-voice-gemini"
              aria-pressed={voicePref === 'gemini'}
              className={`px-3 py-1.5 rounded text-xs border transition ${voicePref === 'gemini' ? 'bg-white text-black border-white' : 'bg-[#222] text-gray-200 border-[#444] hover:bg-[#333]'}`}
            >
              {tx("Gemini awaaz (Leda)")}
            </button>
          </div>
          <p className="text-xs text-gray-400">{tx("Gemini awaaz chunne par Zubaan ke jawab ka text Google ko jaata hai. Grahak ki awaaz kabhi nahi.")}</p>
        </div>

        {/* Voice Check Section */}
        <div className="py-3 border-b border-[#262626] space-y-3">
          <div>
            <span className="text-gray-200 font-medium text-sm block">{tx("Device TTS Voice Check:")}</span>
            <span className="text-gray-400 text-xs">
              {tx("Aapke is device par Hindi, Kannada, Marathi, English ke local voices uplabdh hain ya nahi.")}
            </span>
          </div>

          {voiceTestFeedback && (
            <div className="p-2.5 bg-[#1a1a1a] border border-[#333] rounded text-emerald-400 text-xs font-mono">
              {voiceTestFeedback}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { code: 'hi-IN', key: 'hi', name: 'Hindi (हिन्दी)' },
              { code: 'kn-IN', key: 'kn', name: 'Kannada (ಕನ್ನಡ)' },
              { code: 'mr-IN', key: 'mr', name: 'Marathi (मराठी)' },
              { code: 'en-IN', key: 'en', name: 'English (Indian)' },
            ].map((langItem) => {
              const v = deviceVoices.find((dv) => dv.code === langItem.code);
              return (
                <div key={langItem.code} className="p-3 bg-[#171717] border border-[#2b2b2b] rounded-lg flex items-center justify-between">
                  <div>
                    <div className="font-medium text-white text-xs">{langItem.name}</div>
                    <div className="text-xs text-gray-400 font-mono mt-0.5">
                      {v?.hasVoice ? (
                        <span className="text-emerald-400">✓ {v.voiceName || 'Local voice uplabdh'}</span>
                      ) : (
                        <span className="text-amber-400">{tx("Is device par awaaz nahi hai")}</span>
                      )}
                    </div>
                  </div>
                  {langItem.key === 'hi' && (
                    <button onClick={() => handleTestVoice('hi-IN')} data-voice="st-test-voice-hi" className="px-2.5 py-1 bg-[#222] hover:bg-[#333] border border-[#444] rounded text-xs text-gray-200 transition font-mono">{tx("Test voice")}</button>
                  )}
                  {langItem.key === 'kn' && (
                    <button onClick={() => handleTestVoice('kn-IN')} data-voice="st-test-voice-kn" className="px-2.5 py-1 bg-[#222] hover:bg-[#333] border border-[#444] rounded text-xs text-gray-200 transition font-mono">{tx("Test voice")}</button>
                  )}
                  {langItem.key === 'mr' && (
                    <button onClick={() => handleTestVoice('mr-IN')} data-voice="st-test-voice-mr" className="px-2.5 py-1 bg-[#222] hover:bg-[#333] border border-[#444] rounded text-xs text-gray-200 transition font-mono">{tx("Test voice")}</button>
                  )}
                  {langItem.key === 'en' && (
                    <button onClick={() => handleTestVoice('en-IN')} data-voice="st-test-voice-en" className="px-2.5 py-1 bg-[#222] hover:bg-[#333] border border-[#444] rounded text-xs text-gray-200 transition font-mono">{tx("Test voice")}</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Phone Karega: saved contacts that may be called */}
        <PhoneContacts />

        {/* Panch: the owner's limits for suggested concessions */}
        <PanchPolicySettings />

        {/* 22-Language Support Matrix (Section 9) */}
        <div className="py-2 space-y-3">
          <div className="flex justify-between items-center">
            <div>
              <span className="text-gray-200 font-medium text-sm block">{tx("22 Official Indian Languages Support Matrix:")}</span>
              <span className="text-gray-400 text-xs">{tx("Bharatiya Samvidhan ki 22 bhashayein aur unki Zubaan capabilities.")}</span>
            </div>
            <button
              onClick={() => setShowMatrix(!showMatrix)}
              data-voice="st-toggle-matrix"
              className="px-3 py-1 bg-[#1f1f1f] hover:bg-[#282828] text-gray-300 rounded text-xs font-mono border border-[#333]"
            >
              {showMatrix ? tx('Matrix Chupao') : tx('Matrix Dikhao (22 Languages)')}
            </button>
          </div>

          {showMatrix && (
            <div className="overflow-x-auto mt-2 border border-[#262626] rounded-lg">
              <table className="w-full text-left text-xs font-mono text-gray-300 border-collapse">
                <thead className="bg-[#0c0c0c] text-xs uppercase text-gray-400 border-b border-[#262626]">
                  <tr>
                    <th className="p-2.5">{tx("Code")}</th>
                    <th className="p-2.5">{tx("Bhasha (Language)")}</th>
                    <th className="p-2.5">{tx("Lipi (Script)")}</th>
                    <th className="p-2.5">{tx("Direction")}</th>
                    <th className="p-2.5">{tx("STT Voice")}</th>
                    <th className="p-2.5">{tx("TTS Voice")}</th>
                    <th className="p-2.5">{tx("Number Words")}</th>
                    <th className="p-2.5">{tx("Status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1f1f1f]">
                  {languages.map((l) => (
                    <tr key={l.code} className="hover:bg-[#181818] transition">
                      <td className="p-2.5 text-gray-400">{l.code}</td>
                      <td className="p-2.5 font-medium text-white">
                        {l.name} <span className="text-gray-400 font-normal">({l.nativeName})</span>
                      </td>
                      <td className="p-2.5 text-gray-400">{l.script}</td>
                      <td className="p-2.5 uppercase text-xs">
                        <span className={l.direction === 'rtl' ? 'text-amber-400 font-bold' : 'text-gray-400'}>
                          {l.direction}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className={l.capabilities.stt ? 'text-emerald-400' : 'text-gray-600'}>
                          {l.capabilities.stt ? '✓ Supported' : '— Text only'}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className={l.capabilities.tts ? 'text-emerald-400' : 'text-gray-600'}>
                          {l.capabilities.tts ? '✓ Supported' : '— Text only'}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className={l.capabilities.numberWords ? 'text-emerald-400' : 'text-gray-600'}>
                          {l.capabilities.numberWords ? '✓ Code parser' : 'Digits only'}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className={`px-1.5 py-0.5 rounded text-xs ${l.capabilities.verified ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-gray-900 text-gray-500'}`}>
                          {l.capabilities.verified ? 'Reviewed' : 'Automated'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
