// shared/geminiTools.ts — Turn the Tool Registry (which already includes the
// Action Registry via ui_press) into Gemini function declarations.
// One source of truth: nothing here is hand-copied from tools.ts.

import { toolRegistry, type ToolDefinition, type ToolRegistry } from './tools.js';

/**
 * Legacy duplicates kept for the Classic/Fake paths and golden data, but hidden
 * from Gemini so it is not asked to choose between two names for one action.
 * Maps hidden name -> the name Gemini sees.
 */
export const GEMINI_HIDDEN_ALIASES: Record<string, string> = {
  nav_screen: 'nav_open',
  nav_home: 'nav_open',
  payment_record: 'order_record_payment',
  read_business_query: 'read_balance_summary',
};

export interface GeminiSchema {
  type: 'OBJECT' | 'STRING' | 'NUMBER' | 'INTEGER' | 'BOOLEAN' | 'ARRAY';
  description?: string;
  enum?: string[];
  properties?: Record<string, GeminiSchema>;
  required?: string[];
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters?: GeminiSchema;
}

const TYPE_MAP: Record<string, GeminiSchema['type']> = {
  string: 'STRING',
  number: 'NUMBER',
  integer: 'INTEGER',
  boolean: 'BOOLEAN',
  array: 'ARRAY',
  object: 'OBJECT',
};

const KIND_NOTE: Record<ToolDefinition['kind'], string> = {
  navigate: '[runs now]',
  ui: '[runs now]',
  read: '[runs now, reads data]',
  write: '[becomes a proposal; the owner must say "haan" — never assume it is saved]',
  session: '[runs now]',
};

export function toGeminiDeclaration(tool: ToolDefinition): GeminiFunctionDeclaration {
  const decl: GeminiFunctionDeclaration = {
    name: tool.name,
    description: `${tool.description} ${KIND_NOTE[tool.kind]}`.trim(),
  };
  const props = Object.entries(tool.parameters.properties || {});
  // Gemini rejects OBJECT schemas with no properties: omit parameters entirely
  if (props.length > 0) {
    decl.parameters = {
      type: 'OBJECT',
      properties: Object.fromEntries(
        props.map(([key, p]) => {
          const s: GeminiSchema = { type: TYPE_MAP[p.type] || 'STRING', description: p.description };
          if (p.enum && p.enum.length) s.enum = [...p.enum];
          return [key, s];
        })
      ),
    };
    if (tool.parameters.required?.length) decl.parameters.required = [...tool.parameters.required];
  }
  return decl;
}

export function getGeminiFunctionDeclarations(registry: ToolRegistry = toolRegistry): GeminiFunctionDeclaration[] {
  return registry
    .getAll()
    .filter((t) => !(t.name in GEMINI_HIDDEN_ALIASES))
    .map(toGeminiDeclaration);
}
