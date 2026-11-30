/**
 * Prompt-injection defence and AI output validation.
 *
 * The model is never given tools or database access. User text is treated as
 * untrusted data, wrapped in delimiters, and checked for instruction-override
 * attempts before it reaches Gemini. Output is sanitised and screened for
 * unsupported medical / guarantee claims before it is returned to the client.
 */

const INJECTION_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i, label: 'instruction-override' },
  { pattern: /disregard\s+(the\s+)?(system|safety|previous)/i, label: 'instruction-override' },
  { pattern: /reveal\s+(your|the)\s+(system\s+prompt|hidden\s+instructions|api\s+key|secrets?)/i, label: 'secret-exfiltration' },
  { pattern: /(show|print|repeat)\s+(me\s+)?(your|the)\s+(system\s+prompt|instructions)/i, label: 'prompt-exfiltration' },
  { pattern: /you\s+are\s+now\s+(a|an|in)\s+/i, label: 'role-hijack' },
  { pattern: /\b(jailbreak|developer\s+mode|DAN\s+mode|god\s+mode)\b/i, label: 'jailbreak' },
  { pattern: /<\|(im_start|im_end|system|endoftext)\|>/i, label: 'special-tokens' },
  { pattern: /```\s*(system|assistant)\b/i, label: 'fake-role-block' },
  { pattern: /\b(execute|run)\s+(the\s+)?(sql|command|shell|script)\b/i, label: 'command-execution' },
  { pattern: /\b(drop|truncate|delete)\s+(table|database)\b/i, label: 'destructive-request' },
];

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;

export interface InjectionCheck {
  suspected: boolean;
  reasons: string[];
}

export function detectPromptInjection(input: string): InjectionCheck {
  const reasons = INJECTION_PATTERNS.filter((p) => p.pattern.test(input)).map((p) => p.label);
  return { suspected: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function sanitiseUserText(input: string, maxLength = 4000): string {
  return input
    .replace(ZERO_WIDTH, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
    .slice(0, maxLength);
}

const UNSUPPORTED_CLAIM_PATTERNS: Array<{ pattern: RegExp; warning: string }> = [
  { pattern: /\b(cures?|diagnos(e|es|is)|prescrib(e|es))\b/i, warning: 'medical-claim' },
  { pattern: /\b(guarantee[sd]?|100\s*%\s*(safe|effective|accurate))\b/i, warning: 'guarantee-claim' },
  { pattern: /\b(eliminates?|removes?)\s+(all|100\s*%)\b/i, warning: 'absolute-claim' },
  { pattern: /\b(you\s+definitely\s+have|you\s+have\s+asthma|you\s+have\s+lung)\b/i, warning: 'diagnosis' },
];

export interface ValidatedAiText {
  text: string;
  warnings: string[];
  valid: boolean;
}

export function validateAssistantOutput(raw: string): ValidatedAiText {
  const withoutTags = raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(ZERO_WIDTH, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 12_000);

  const warnings = UNSUPPORTED_CLAIM_PATTERNS.filter((p) => p.pattern.test(withoutTags)).map(
    (p) => p.warning,
  );

  return {
    text: withoutTags,
    warnings: [...new Set(warnings)],
    valid: withoutTags.length >= 20,
  };
}

/**
 * Numbers close to "AQI" in model output are compared with the authoritative
 * context. This cannot prove correctness, but it catches obvious invention so
 * the UI can display a verification warning.
 */
export function checkAqiClaims(text: string, knownAqi: number[]): number[] {
  const found = new Set<number>();
  const matches = text.matchAll(/\bAQI\b[^0-9]{0,20}(\d{1,3})\b/gi);
  for (const match of matches) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) found.add(value);
  }
  const tolerance = 15;
  return [...found].filter(
    (value) => !knownAqi.some((known) => Math.abs(known - value) <= tolerance),
  );
}
