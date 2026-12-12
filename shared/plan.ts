// shared/plan.ts — Zod schema & validator for LLM-generated execution plans

import { z } from 'zod';
import { toolRegistry, type ToolRegistry } from './tools.js';
import { isPressableControl } from './uiPress.js';

export const PlanStepSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === 'object') {
      const copy = { ...val };
      if (!copy.args && copy.params) {
        copy.args = copy.params;
      }
      return copy;
    }
    return val;
  },
  z.object({
    tool: z.string(),
    args: z.record(z.unknown()).default({}),
    confidence: z.number().min(0).max(1).default(1),
  })
);

export const ClarificationSchema = z.object({
  question: z.string(),
  options: z.array(z.string()).default([]),
});

export const PlanSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === 'object') {
      const copy = { ...val };
      if (copy.clarification && !copy.needs_clarification) {
        copy.needs_clarification =
          typeof copy.clarification === 'string'
            ? { question: copy.clarification, options: [] }
            : copy.clarification;
      }
      return copy;
    }
    return val;
  },
  z.object({
    language: z.string().default('hi'),
    steps: z.array(PlanStepSchema).max(4, 'Plan exceeds maximum allowed steps of 4').default([]),
    needs_clarification: ClarificationSchema.nullable().default(null),
    reply_hint: z.string().max(160).default(''),
  })
);

export type PlanStep = z.infer<typeof PlanStepSchema>;
export type Plan = z.infer<typeof PlanSchema>;

// Forbidden tool names that the LLM is never allowed to execute
const FORBIDDEN_CONFIRM_TOOLS = new Set([
  'confirm',
  'confirm_proposal',
  'reject',
  'reject_proposal',
  'proposal_confirm',
  'proposal_reject',
  'confirm_yes',
  'confirm_no',
  'haan',
  'nahi',
]);

export interface PlanValidationResult {
  valid: boolean;
  plan?: Plan;
  error?: string;
  violations?: string[];
}

/**
 * Validates an LLM plan:
 * 1. Matches Zod schema
 * 2. Max 4 steps
 * 3. Every tool name is registered in ToolRegistry
 * 4. LLM can NEVER confirm or reject proposals (Safety rule)
 */
export interface ValidatePlanOptions {
  /** Reject steps missing required args or using values outside an enum (used for Gemini). */
  strictArgs?: boolean;
}

export function validatePlan(
  rawInput: unknown,
  registry: ToolRegistry = toolRegistry,
  options: ValidatePlanOptions = {}
): PlanValidationResult {
  const parseResult = PlanSchema.safeParse(rawInput);
  if (!parseResult.success) {
    return {
      valid: false,
      error: 'Plan schema validation failed: ' + parseResult.error.message,
      violations: parseResult.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    };
  }

  const plan = parseResult.data;

  // Max 4 steps check
  if (plan.steps.length > 4) {
    return {
      valid: false,
      error: 'Plan exceeds maximum allowed steps of 4',
      violations: [`Found ${plan.steps.length} steps, maximum is 4`],
    };
  }

  // Tool validation
  for (const step of plan.steps) {
    const toolName = step.tool.toLowerCase().trim();

    // Check safety rule: LLM cannot confirm or reject proposals
    if (FORBIDDEN_CONFIRM_TOOLS.has(toolName) || toolName.includes('confirm') || toolName.includes('reject')) {
      return {
        valid: false,
        error: `Security violation: LLM cannot confirm or reject proposals (attempted "${step.tool}")`,
        violations: [`Tool "${step.tool}" forbidden: confirmation is reserved for owner fast-path`],
      };
    }

    // Check tool exists in registry
    const toolDef = registry.get(step.tool);
    if (!toolDef) {
      return {
        valid: false,
        error: `Unknown tool "${step.tool}"`,
        violations: [`Tool "${step.tool}" is not registered in the Action Tool Registry`],
      };
    }

    // ui_press may only press allow-listed, non-consequential controls (never confirm.yes etc.)
    if (toolName === 'ui_press' && !isPressableControl((step.args as any)?.control)) {
      return {
        valid: false,
        error: `ui_press control "${String((step.args as any)?.control)}" is not allowed`,
        violations: [`Control "${String((step.args as any)?.control)}" is not a pressable, non-consequential control`],
      };
    }

    if (options.strictArgs) {
      const args = (step.args || {}) as Record<string, unknown>;
      for (const req of toolDef.parameters.required || []) {
        const v = args[req];
        if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
          return {
            valid: false,
            error: `Tool "${step.tool}" is missing required argument "${req}"`,
            violations: [`${step.tool}.${req}: required`],
          };
        }
      }
      for (const [key, prop] of Object.entries(toolDef.parameters.properties || {})) {
        const v = args[key];
        if (v !== undefined && prop.enum && !prop.enum.includes(String(v))) {
          return {
            valid: false,
            error: `Tool "${step.tool}" argument "${key}" has value "${String(v)}" outside its allowed list`,
            violations: [`${step.tool}.${key}: not in enum`],
          };
        }
      }
    }
  }

  return {
    valid: true,
    plan,
  };
}
