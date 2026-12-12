// server/brain/contextPacker.ts — Builds strictly grounded, token-conserving context pack for Zubaan LLM

import { db } from '../db.js';
import { toolRegistry } from '@zubaan/shared';
import type { ContextPack } from '../providers/llm.js';
import { getPendingProposal } from '../assistant.js';

export interface ContextPackOptions {
  text: string;
  ownerId?: number;
  currentScreen?: string;
  language?: string;
  history?: Array<{ user: string; tool?: string; result?: string }>;
}

export function buildContextPack(options: ContextPackOptions): ContextPack {
  const { text, ownerId = 1, currentScreen = 'promises', language = 'hi', history = [] } = options;

  // 1. Time & Date
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'Asia/Kolkata',
  });

  // 2. Candidate entities: fuzzy match against db commitments/customers + recent active
  const candidateMap = new Map<number, { id: number; name: string; phone?: string }>();

  try {
    // Recent active customers (limit 5)
    const recent = db
      .prepare(`
        SELECT id, customer_name as name, customer_phone as phone
        FROM commitments
        WHERE owner_id = ?
        ORDER BY id DESC
        LIMIT 5
      `)
      .all(ownerId) as Array<{ id: number; name: string; phone?: string }>;

    for (const r of recent) {
      if (r.name) candidateMap.set(r.id, r);
    }

    // Fuzzy matching against words in transcript (limit up to 8)
    const words = text
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    if (words.length > 0) {
      const allRows = db
        .prepare(`
          SELECT id, customer_name as name, customer_phone as phone
          FROM commitments
          WHERE owner_id = ?
        `)
        .all(ownerId) as Array<{ id: number; name: string; phone?: string }>;

      for (const row of allRows) {
        if (!row.name) continue;
        const lowerName = row.name.toLowerCase();
        for (const w of words) {
          if (lowerName.includes(w) || w.includes(lowerName)) {
            candidateMap.set(row.id, row);
            break;
          }
        }
        if (candidateMap.size >= 13) break;
      }
    }
  } catch (err) {
    // Fallback if db query fails
  }

  // 3. Visible rows (first 8 commitments on current screen)
  const visibleRows: Array<{ id: string | number; label: string }> = [];
  try {
    const rows = db
      .prepare(`
        SELECT id, customer_name, total_amount, status
        FROM commitments
        WHERE owner_id = ?
        ORDER BY id DESC
        LIMIT 8
      `)
      .all(ownerId) as Array<{ id: number; customer_name: string; total_amount: number; status: string }>;

    for (const r of rows) {
      visibleRows.push({
        id: r.id,
        label: `${r.customer_name || 'Customer'}: ₹${r.total_amount || 0} (${r.status || 'open'})`,
      });
    }
  } catch {}

  // 4. Pending proposal
  const pending = getPendingProposal(ownerId);
  const pendingProposal = pending
    ? {
        id: pending.id,
        summary: `${pending.kind} for ${pending.payload?.customer_name || 'customer'} (₹${pending.payload?.total_amount || pending.payload?.amount || 0})`,
        created_at: pending.expires_at || now.toISOString(),
      }
    : null;

  // 5. Filtered available tools for context pack (Section 3 & 5)
  const transcriptTokens = text.split(/\s+/);
  const availableTools = toolRegistry.getFiltered(currentScreen, transcriptTokens);

  return {
    text,
    owner: {
      id: ownerId,
      name: 'Aditya Textiles',
      trade: 'textile',
    },
    now: {
      iso: now.toISOString(),
      weekday: dateStr,
      timezone: 'Asia/Kolkata',
    },
    language,
    current_screen: currentScreen,
    visible_rows: visibleRows,
    candidate_entities: Array.from(candidateMap.values()).slice(0, 8),
    history: history.slice(-6),
    pending_proposal: pendingProposal,
    available_tools: availableTools.map((t) => ({
      name: t.name,
      description: t.description,
      kind: t.kind,
      parameters: t.parameters,
    })),
  };
}
