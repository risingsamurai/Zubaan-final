// Each browser suite sets the brain mode it needs at its start, so no suite depends on what an earlier one left.
export async function useBrainMode(base: string, mode: 'classic' | 'ai' | 'gemini' | 'auto'): Promise<string | null> {
  try {
    const before = await (await fetch(`${base}/api/config`)).json().catch(() => null);
    await fetch(`${base}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: mode }) });
    return before?.brain_mode ?? null;
  } catch { return null; }
}
