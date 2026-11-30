/** JSON Schemas for Gemini structured generation (validated again with zod). */

const category = {
  type: 'string',
  enum: ['outdoor', 'indoor', 'travel', 'energy', 'community', 'health'],
};

const exposureRisk = { type: 'string', enum: ['low', 'moderate', 'high'] };

export const PLANNER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'items'],
  properties: {
    summary: { type: 'string', description: 'One or two sentences summarising the day.' },
    items: {
      type: 'array',
      minItems: 4,
      maxItems: 10,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'startTime',
          'endTime',
          'activity',
          'recommendation',
          'rationale',
          'category',
          'exposureRisk',
        ],
        properties: {
          startTime: { type: 'string', description: '24-hour local time HH:MM' },
          endTime: { type: 'string', description: '24-hour local time HH:MM' },
          activity: { type: 'string' },
          recommendation: { type: 'string' },
          rationale: { type: 'string' },
          category,
          exposureRisk,
        },
      },
    },
  },
};

export const INDOOR_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'recommendations'],
  properties: {
    summary: { type: 'string' },
    recommendations: {
      type: 'array',
      minItems: 4,
      maxItems: 8,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'tier',
          'title',
          'action',
          'why',
          'costEstimate',
          'effort',
          'evidence',
          'priority',
        ],
        properties: {
          tier: { type: 'string', enum: ['free', 'low', 'medium', 'long-term'] },
          title: { type: 'string' },
          action: { type: 'string' },
          why: { type: 'string' },
          costEstimate: { type: 'string' },
          effort: { type: 'string', enum: ['low', 'medium', 'high'] },
          evidence: { type: 'string' },
          priority: { type: 'integer', minimum: 1, maximum: 8 },
        },
      },
    },
  },
};

export const BRIEF_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'summary', 'actions'],
  properties: {
    headline: { type: 'string' },
    summary: { type: 'string' },
    actions: {
      type: 'array',
      minItems: 2,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'action', 'why', 'when', 'cost', 'impact'],
        properties: {
          title: { type: 'string' },
          action: { type: 'string' },
          why: { type: 'string' },
          when: { type: 'string' },
          cost: { type: 'string' },
          impact: { type: 'string' },
        },
      },
    },
  },
};
