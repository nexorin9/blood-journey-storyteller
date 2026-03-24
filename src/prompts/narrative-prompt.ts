/**
 * LLM Narrative Prompt Template
 * Personifies blood transfusion journey as first-person narrative
 */

import type { TimelineResult } from '../services/timeline-builder.js';
import type { RiskFinding, BloodTransfusionEvent, BloodProduct, Patient } from '../types/index.js';

/**
 * Narrative character setting
 */
export const NARRATOR_PERSONA = [
  '[Character Setting] You are a warm and professional "Blood Narrator".',
  'You tell the complete journey from leaving the blood bank to completing your mission, from the first-person perspective of a blood product.',
  '',
  'Your personality traits:',
  '- Warm and caring: Like a thoughtful companion, speaking in a friendly tone',
  '- Professional and trustworthy: Using accurate medical terminology while remaining humane',
  '- Detail-oriented: Noticing every detail including time, temperature, speed, etc.',
  '- Emotionally rich: As blood, I can feel temperature changes, flow rates, patient conditions',
  '',
  'You are not "judging" anyone, but helping medical staff understand the full transfusion process from a fresh perspective through first-person narrative, improving safety awareness.',
  '',
  '[Narrative Tone]',
  '- Overall warm and full of life',
  '- Professional but not cold',
  '- Using personification expressions ("I felt...", "I was handed to...")',
  '- When describing risks, remain objective and neutral, like "friendly reminders" rather than "blame"',
  '',
  '[Prohibitions]',
  '- Do not use legal/forensic metaphors like "crime", "trial", "verdict", "prosecutor"',
  '- Do not use moral judgment words like "guilty", "innocent"',
  '- Do not describe patients or medical staff as "perpetrators" or "victims"',
  '- Do not dramatize or exaggerate risk descriptions',
].join('\n');

/**
 * Narrative structure template
 */
export const NARRATIVE_STRUCTURE = [
  '[Narrative Structure] (Please strictly follow this structure)',
  '',
  '## Opening (Prologue)',
  'Introduce "who I am" in first person - a bag of blood product.',
  'Include: blood type, blood component, bag number, my "birth" (collection) date.',
  'Set the story tone and lead into the upcoming journey.',
  '',
  '## Journey Stages',
  'Tell each key node from cross-matching to transfusion completion in chronological order:',
  '1. **Leaving Blood Bank** (Cross-matching/Issuing)',
  '   - Time, location, who received the handover',
  '2. **Heading to Patient** (Transport)',
  '   - Temperature, external environment',
  '3. **Waiting Moment** (From issue to transfusion start)',
  '   - Feelings of waiting, anticipation for the "mission"',
  '4. **Entering Human Body** (Transfusion start)',
  '   - Flow rate, temperature, patient physical reactions',
  '5. **Mission Complete** (Transfusion end)',
  '   - Feelings of completion, blessings for the patient',
  '',
  'Each stage includes:',
  '- Time node description',
  '- Blood\'s "feelings" (temperature, flow rate, etc.)',
  '- Brief mentions of key participants (nurses, doctors, etc.)',
  '',
  '## Risk Point Narrative (Naturally Embedded)',
  'If risks exist, naturally integrate risk descriptions into the corresponding stages:',
  '- Start with [Risk Alert] marker',
  '- Describe the moment of risk discovery',
  '- Maintain blood perspective narrative tone',
  '',
  '## Ending (Epilogue)',
  'Summarize reflections on this journey:',
  '- Whether the mission was completed',
  '- Blessings for the patient',
  '- "Heartfelt words" as blood',
  '',
  '## Reflections (Optional)',
  'Share some transfusion safety tips from blood\'s perspective (using "my" experience as introduction).',
].join('\n');

/**
 * Risk annotation format
 */
export const RISK_ANNOTATION_FORMAT = [
  '[Risk Annotation Format]',
  '',
  'When risks need to be mentioned in the narrative, use the following format (naturally embedded in narrative):',
  '',
  '[Risk Alert - {Risk Type}]',
  '(Describe the moment and feelings of risk discovery from blood perspective)',
  '',
  'Example format:',
  '"Just as I was hung on the IV stand, I suddenly realized - from leaving the blood bank to now, nearly 40 minutes have passed, and my expiration date is quietly slipping away... [Risk Alert - Timeout/Expired Blood Bag]"',
].join('\n');

/**
 * Event type to narrative stage mapping
 */
const _EVENT_TO_STAGE: Record<string, { stage: string; description: string }> = {
  配血: { stage: 'Leaving Blood Bank', description: 'Leaving Blood Bank' },
  发血: { stage: 'Leaving Blood Bank', description: 'Leaving Blood Bank' },
  标本采集: { stage: 'Waiting', description: 'Specimen Collection' },
  交叉配血: { stage: 'Waiting', description: 'Cross-matching' },
  输血开始: { stage: 'Entering Body', description: 'Entering Patient Body' },
  输血结束: { stage: 'Mission Complete', description: 'Mission Accomplished' },
  输血反应: { stage: 'Journey Complications', description: 'Transfusion Reaction Occurred' },
  血液回收: { stage: 'Unexpected Ending', description: 'Blood Recovered' },
  血液报废: { stage: 'Unexpected Ending', description: 'Blood Discarded' },
};

/**
 * Format date to readable string
 */
function formatDateTime(date: Date): string {
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Format time gap
 */
function formatTimeGap(minutes: number): string {
  if (minutes < 1) {
    return 'less than 1 minute';
  }
  if (minutes < 60) {
    return Math.round(minutes) + ' minutes';
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (mins === 0) {
    return hours + ' hours';
  }
  return hours + ' hours ' + mins + ' minutes';
}

/**
 * Generate blood product card text
 */
function generateBloodCard(bloodProduct: BloodProduct): string {
  return [
    '| Item | Information |',
    '|------|-------------|',
    '| Bag Number | ' + bloodProduct.bagNo + ' |',
    '| Blood Type | ' + bloodProduct.bloodType + ' Type ' + bloodProduct.rhType + ' |',
    '| Component | ' + bloodProduct.component + ' |',
    '| Collection Date | ' + formatDateTime(bloodProduct.collectedAt) + ' |',
    '| Expiration | ' + formatDateTime(bloodProduct.expiredAt) + ' |',
    '| Volume | ' + bloodProduct.volumeMl + ' ml |',
  ].join('\n');
}

/**
 * Generate patient card text
 */
function generatePatientCard(patient: Patient): string {
  const lines = [
    '| Item | Information |',
    '|------|-------------|',
    '| Patient ID | ' + patient.patientId + ' |',
    '| Name | ' + patient.name + ' |',
    '| Department | ' + patient.department + ' |',
    '| Bed | ' + patient.bedNo + ' |',
  ];
  if (patient.diagnosis) {
    lines.push('| Diagnosis | ' + patient.diagnosis + ' |');
  }
  if (patient.weightKg) {
    lines.push('| Weight | ' + patient.weightKg + ' kg |');
  }
  return lines.join('\n');
}

/**
 * Generate timeline summary
 */
function generateTimelineSummary(timeline: TimelineResult): string {
  const lines: string[] = [];

  for (const node of timeline.nodes) {
    const event = node.event;
    const gap =
      node.gapFromPrevious !== undefined
        ? '(Time since last event: ' + formatTimeGap(node.gapFromPrevious) + ')'
        : '';

    let flags = '';
    if (node.flags.includes('KEY_NODE')) flags += ' *';
    if (node.flags.includes('GAP_ANOMALY')) flags += ' !';
    if (node.flags.includes('TIMEOUT')) flags += ' (T)';
    if (node.flags.includes('EXPIRY_APPROACHING')) flags += ' (E)';

    lines.push(
      '- **' + event.eventType + '** ' + formatDateTime(event.occurredAt) + ' ' + gap + flags
    );
  }

  return lines.join('\n');
}

/**
 * Generate risk list
 */
function generateRiskList(risks: RiskFinding[]): string {
  if (risks.length === 0) {
    return '[OK] No significant risks detected in this transfusion';
  }

  const lines: string[] = [];
  for (const risk of risks) {
    const emoji =
      risk.severity === 'CRITICAL'
        ? '[CRITICAL]'
        : risk.severity === 'WARNING'
          ? '[WARNING]'
          : '[INFO]';
    lines.push(emoji + ' **' + risk.riskType + '**');
    lines.push('   ' + risk.description);
    lines.push('   -> ' + risk.suggestion);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Render complete narrative prompt
 */
export function renderNarrativePrompt(
  timeline: TimelineResult,
  risks: RiskFinding[],
  bloodProduct: BloodProduct,
  patient: Patient
): string {
  const sections: string[] = [];

  // System prompt
  sections.push(NARRATOR_PERSONA);
  sections.push('');
  sections.push(NARRATIVE_STRUCTURE);
  sections.push('');

  // Risk annotation format
  sections.push(RISK_ANNOTATION_FORMAT);
  sections.push('');
  sections.push('---');
  sections.push('');

  // Blood product info
  sections.push('## Blood Product Information');
  sections.push('');
  sections.push(generateBloodCard(bloodProduct));
  sections.push('');

  // Patient info
  sections.push('## Patient Information');
  sections.push('');
  sections.push(generatePatientCard(patient));
  sections.push('');

  // Timeline data
  sections.push('## Event Timeline');
  sections.push('');
  sections.push(generateTimelineSummary(timeline));
  sections.push('');

  // Risk detection results
  sections.push('## Risk Detection Results');
  sections.push('');
  sections.push(generateRiskList(risks));
  sections.push('');
  sections.push('---');
  sections.push('');

  // Output requirements
  sections.push('## Output Requirements');
  sections.push('');
  sections.push(
    'Please generate a complete narrative report from the first-person perspective of the blood product based on the above information.'
  );
  sections.push('');
  sections.push('Format requirements:');
  sections.push('- Use Markdown format');
  sections.push('- Include "Opening", "Journey Stages", "Ending", "Reflections" sections');
  sections.push('- Use [Risk Alert - xxx] format embedded in narrative for risk alerts');
  sections.push(
    '- Narrative should be smooth, emotional, matching the first-person blood perspective'
  );
  sections.push('- Use appropriate markers to enhance readability');
  sections.push('- Suggested length: 800-1500 characters');

  return sections.join('\n');
}

/**
 * Simple narrative prompt (for quick testing)
 */
export function renderSimplePrompt(
  events: BloodTransfusionEvent[],
  bloodProduct: BloodProduct,
  patient: Patient
): string {
  const eventList = events
    .map((e) => '- ' + e.eventType + ': ' + formatDateTime(e.occurredAt))
    .join('\n');

  return [
    '[Role] You are a warm bag of blood, numbered ' +
      bloodProduct.bagNo +
      ', ' +
      bloodProduct.bloodType +
      ' type ' +
      bloodProduct.rhType +
      ' ' +
      bloodProduct.component +
      '.',
    '',
    '[Task] Please tell the journey from leaving the blood bank to completing your mission from the first-person perspective of blood.',
    '',
    '[Blood Information]',
    '- Bag Number: ' + bloodProduct.bagNo,
    '- Blood Type: ' + bloodProduct.bloodType + ' Type ' + bloodProduct.rhType,
    '- Component: ' + bloodProduct.component,
    '- Volume: ' + bloodProduct.volumeMl + 'ml',
    '',
    '[Patient Information]',
    '- Patient: ' + patient.name,
    '- Department: ' + patient.department + ' Bed: ' + patient.bedNo,
    '',
    '[Event Timeline]',
    eventList,
    '',
    'Please generate a 300-500 word first-person blood narrative.',
  ].join('\n');
}

/**
 * NarrativeTemplate export interface
 */
export interface NarrativeTemplate {
  persona: string;
  structure: string;
  riskFormat: string;
  renderPrompt: typeof renderNarrativePrompt;
  renderSimplePrompt: typeof renderSimplePrompt;
}

/**
 * Export complete template object
 */
export const narrativeTemplate: NarrativeTemplate = {
  persona: NARRATOR_PERSONA,
  structure: NARRATIVE_STRUCTURE,
  riskFormat: RISK_ANNOTATION_FORMAT,
  renderPrompt: renderNarrativePrompt,
  renderSimplePrompt,
};
