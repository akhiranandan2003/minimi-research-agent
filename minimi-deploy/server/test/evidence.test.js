import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTemporalAnswerExtractor,
  TEMPORAL_ANSWER_FORMAT,
  validateTemporalAnswerEvidenceMentions,
  validateTemporalAnswerNumbers,
  validateTemporalEvidence,
} from '../src/agent/evidence.js';
import { extractTemporalTargets } from '../src/agent/logic.js';

const referenceDate = new Date('2026-11-24T00:00:00Z');
const targets = extractTemporalTargets('Compare CPI inflation in 2020 with the latest available figure.');

const baselineSource = {
  citation: 1,
  title: '2020 annual CPI inflation for all urban consumers in the United States',
  url: 'https://stats.example/cpi-2020',
  publishedDate: '2021-01-12',
  content: '2020 annual CPI inflation for all urban consumers in the United States was 2.1% annual average.',
};

const latestSource = {
  citation: 2,
  title: 'Latest 2025 annual CPI inflation for all urban consumers in the United States',
  url: 'https://stats.example/cpi-latest',
  publishedDate: '2026-10-15',
  content: 'Latest 2025 annual CPI inflation for all urban consumers in the United States was 3.0% annual average.',
};

function claim(source, { value, period, citation, unit = '%', evidenceType = 'web', quote } = {}) {
  return {
    evidence_type: evidenceType,
    metric: 'CPI inflation',
    value: value || (citation === 1 ? '2.1%' : '3.0%'),
    unit,
    observation_period: period || (citation === 1 ? '2020 annual' : '2025 annual'),
    geography: 'United States',
    population: 'all urban consumers',
    scope: 'annual average',
    source_citation: evidenceType === 'conversation' ? null : citation,
    evidence_quote: quote || source.content,
  };
}

test('structured evidence verifies grounded values and matching comparison dimensions', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, true, JSON.stringify({ targets, result }));
  assert.deepEqual(result.reasons, []);
  assert.equal(result.pair.first.periodId, 'year:2020');
  assert.equal(result.pair.second.periodId, 'latest');
  assert.equal(result.pair.first.numericValue, 2.1);
  assert.equal(result.pair.second.numericValue, 3);
  assert.equal(result.pair.first.sourceCitation, 1);
  assert.equal(result.pair.second.sourceCitation, 2);
});

test('answer numbers are limited to extracted values, observation years, and derived changes', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation moved from 2.1% in 2020 [1] to 3.0% in 2025 [2], an increase of 0.9 percentage points (42.86% relative).',
    result.pair,
  ), true);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 20% between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.4% in 2020 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.1% in 2020 [1] and 3.4% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 1.4 percentage points between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.10% in 2020 [1] and 3.00% in 2025 [2], a 0.90 pp increase (42.86% relative).',
    result.pair,
  ), true);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation decreased by 0.9 percentage points between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 42.86 percentage points between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 42.86 percentage-points between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 0.9 percentage-point between 2020 and 2025 [1] [2].',
    result.pair,
  ), true);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 0.9% between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
});


test('final answer must state both grounded observations and attach each citation to the correct period', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, true);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 2.1% in 2020 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), true);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 3.0% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 2.1% in 2021 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 2.1% in 2020 [2] and 3.0% in 2025 [1].',
    result.pair,
  ), false);
});

test('web citation cannot be borrowed from a different observation later in the answer', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, true);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 2.1% in 2020, while the later figure was 3.0% in 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'CPI inflation was 2.1% in 2020 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), true);
});

test('answer validation rejects nearby values instead of rounding them into a match', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, true);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.14% in 2020 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.1% in 2020 [1] and 3.04% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 0.94 percentage points between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation increased by 42.864% relative between 2020 and 2025 [1] [2].',
    result.pair,
  ), false);

  // Numerically identical trailing-zero formatting remains valid, and a
  // derived relative percentage may be rounded to two decimal places.
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation moved from 2.100% in 2020 [1] to 3.000% in 2025 [2], a 0.900 pp increase (42.86% relative).',
    result.pair,
  ), true);
});

test('different units fail closed even when both periods and values are grounded', () => {
  const differentUnitSource = {
    ...latestSource,
    content: 'Latest 2025 annual CPI inflation for all urban consumers in the United States was 115.2 index points annual average.',
  };
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(differentUnitSource, {
      citation: 2,
      value: '115.2',
      unit: 'index points',
      period: '2025 annual',
      quote: differentUnitSource.content,
    }),
  ], [baselineSource, differentUnitSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, ['not_like_for_like:unit']);
  assert.equal(result.pair, null);
});

test('conflicting values for the same period and dimensions fail closed', () => {
  const conflictingBaselineSource = {
    ...baselineSource,
    citation: 3,
    url: 'https://stats.example/cpi-2020-revised',
    content: '2020 annual CPI inflation for all urban consumers in the United States was 2.5% annual average.',
  };
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(conflictingBaselineSource, { citation: 3, value: '2.5%', period: '2020 annual' }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource, conflictingBaselineSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, ['conflicting_observations:year:2020']);
  assert.equal(result.pair, null);
  assert.equal(result.claims.length, 3);
});

test('corroborating sources with the same value do not create a conflict', () => {
  const corroboratingBaselineSource = {
    ...baselineSource,
    citation: 3,
    url: 'https://stats.example/cpi-2020-mirror',
  };
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(corroboratingBaselineSource, { citation: 3, value: '2.10%', period: '2020 annual' }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource, corroboratingBaselineSource], targets, referenceDate);

  assert.equal(result.verified, true, JSON.stringify(result));
  assert.equal(result.pair.first.numericValue, 2.1);
  assert.equal(result.pair.second.numericValue, 3);
});

test('percent and percentage-point units are distinct during evidence extraction', () => {
  const baselinePointsSource = {
    ...baselineSource,
    content: '2020 annual CPI inflation for all urban consumers in the United States was 2.1 percentage-point annual average.',
  };
  const latestPointsSource = {
    ...latestSource,
    content: 'Latest 2025 annual CPI inflation for all urban consumers in the United States was 3.0 pp annual average.',
  };

  const mislabeledPercent = validateTemporalEvidence([
    claim(baselinePointsSource, {
      citation: 1,
      unit: '%',
      quote: baselinePointsSource.content,
    }),
    claim(latestPointsSource, {
      citation: 2,
      unit: '%',
      period: '2025 annual',
      quote: latestPointsSource.content,
    }),
  ], [baselinePointsSource, latestPointsSource], targets, referenceDate);

  assert.equal(mislabeledPercent.verified, false);
  assert.ok(mislabeledPercent.reasons.includes('missing_grounded_evidence:year:2020'));

  const correctlyLabeledPoints = validateTemporalEvidence([
    claim(baselinePointsSource, {
      citation: 1,
      unit: 'percentage points',
      quote: baselinePointsSource.content,
    }),
    claim(latestPointsSource, {
      citation: 2,
      unit: 'percentage points',
      period: '2025 annual',
      quote: latestPointsSource.content,
    }),
  ], [baselinePointsSource, latestPointsSource], targets, referenceDate);

  assert.equal(correctlyLabeledPoints.verified, true);
  assert.equal(correctlyLabeledPoints.pair.first.unit, 'percentage points');
});

test('unit evidence must be attached to the exact claimed numeric value', () => {
  const mixedUnitSource = {
    ...baselineSource,
    content: '2020 annual CPI inflation for all urban consumers in the United States was 2.1 percentage points, while a separate reference rate was 3.0% annual average.',
  };

  const mislabeledPercent = validateTemporalEvidence([
    claim(mixedUnitSource, {
      citation: 1,
      value: '2.1',
      unit: '%',
      quote: mixedUnitSource.content,
    }),
    claim(latestSource, { citation: 2 }),
  ], [mixedUnitSource, latestSource], targets, referenceDate);

  assert.equal(mislabeledPercent.verified, false);
  assert.ok(mislabeledPercent.reasons.includes('missing_grounded_evidence:year:2020'));

  const correctlyLabeledPoints = validateTemporalEvidence([
    claim(mixedUnitSource, {
      citation: 1,
      value: '2.1',
      unit: 'percentage points',
      quote: mixedUnitSource.content,
    }),
    claim(latestSource, { citation: 2 }),
  ], [mixedUnitSource, latestSource], targets, referenceDate);

  assert.equal(correctlyLabeledPoints.claims.length, 2);
  assert.deepEqual(correctlyLabeledPoints.reasons, ['not_like_for_like:unit']);
});

test('final-answer unit checks do not borrow a nearby number unit', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, true);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.1 percentage points in 2020 [1] and 3.0% in 2025 [2].',
    result.pair,
  ), false);
  assert.equal(validateTemporalAnswerNumbers(
    'CPI inflation was 2.1% in 2020 [1] and 3.0% in 2025 [2], a 0.9 percentage-point increase.',
    result.pair,
  ), true);
});

test('fabricated evidence quotes and values are rejected', () => {
  const fabricated = claim(baselineSource, {
    citation: 1,
    value: '9.9%',
    quote: '2020 annual CPI inflation for all urban consumers in the United States was 9.9% annual average.',
  });
  const result = validateTemporalEvidence([
    fabricated,
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.ok(result.reasons.includes('missing_grounded_evidence:year:2020'));
  assert.equal(result.claims.length, 1);
});

test('a neighboring historical year cannot satisfy an explicitly requested baseline year', () => {
  const wrongYearSource = {
    ...baselineSource,
    title: '2019 annual CPI inflation for all urban consumers in the United States',
    content: '2019 annual CPI inflation for all urban consumers in the United States was 2.1% annual average.',
  };
  const wrongYearClaim = claim(wrongYearSource, {
    citation: 1,
    period: '2019 annual',
    quote: wrongYearSource.content,
  });
  const result = validateTemporalEvidence([
    wrongYearClaim,
    claim(latestSource, { citation: 2 }),
  ], [wrongYearSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.ok(result.reasons.includes('missing_grounded_evidence:year:2020'));
});

test('a stale publication cannot substantiate the latest observation period', () => {
  const staleSource = { ...latestSource, publishedDate: '2022-10-15' };
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(staleSource, { citation: 2 }),
  ], [baselineSource, staleSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.ok(result.reasons.includes('missing_grounded_evidence:latest'));
});

test('an exact stored user message can provide a historical baseline distinct from web evidence', () => {
  const history = [{
    role: 'user',
    content: 'My CPI inflation for all urban consumers in the United States was 2.1% in 2020 annual average.',
  }];
  const conversationClaim = {
    evidence_type: 'conversation',
    metric: 'CPI inflation',
    value: '2.1%',
    unit: '%',
    observation_period: '2020 annual',
    geography: 'United States',
    population: 'all urban consumers',
    scope: 'annual average',
    source_citation: null,
    evidence_quote: history[0].content,
  };
  const result = validateTemporalEvidence([
    conversationClaim,
    claim(latestSource, { citation: 2 }),
  ], [latestSource], targets, referenceDate, history);

  assert.equal(result.verified, true, JSON.stringify({ targets, result }));
  assert.equal(result.pair.first.evidenceType, 'conversation');
  assert.equal(result.pair.first.conversationRole, 'user');
  assert.equal(result.pair.first.sourceCitation, null);
  assert.equal(result.pair.second.evidenceType, 'web');
  assert.equal(result.pair.second.sourceCitation, 2);
  assert.equal(validateTemporalAnswerEvidenceMentions(
    'You previously reported 2.1% in 2020; the latest source reports 3.0% in 2025 [2].',
    result.pair,
  ), true);
});

test('structured extractor uses strict JSON schema and exposes no external tools', async () => {
  const payload = {
    answer: 'The comparison is incomplete.',
    uncertainty: 'Population is not stated.',
    evidence: [],
  };
  const requests = [];
  const extractor = createTemporalAnswerExtractor({
    getClient: () => ({
      responses: {
        async create(request) {
          requests.push(request);
          return { status: 'completed', output_text: JSON.stringify(payload) };
        },
      },
    }),
    model: 'test-model',
  });

  const result = await extractor({
    message: 'Compare CPI inflation in 2020 with the latest available figure.',
    targets,
    sources: [baselineSource],
    history: [{ role: 'user', content: 'Earlier note' }],
  });

  assert.deepEqual(result, payload);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].text.format.type, 'json_schema');
  assert.equal(requests[0].text.format.strict, true);
  assert.deepEqual(requests[0].text.format, TEMPORAL_ANSWER_FORMAT);
  assert.equal(requests[0].tools, undefined);
  assert.equal(requests[0].store, false);
  const input = JSON.parse(requests[0].input[0].content);
  assert.equal(input.web_sources[0].citation, 1);
  assert.equal(input.stored_conversation_messages[0].content, 'Earlier note');
});

test('extractor rejects incomplete or non-JSON model responses', async () => {
  const extractor = createTemporalAnswerExtractor({
    getClient: () => ({
      responses: {
        async create() {
          return { status: 'incomplete', output_text: '' };
        },
      },
    }),
    model: 'test-model',
  });

  await assert.rejects(
    extractor({ message: 'Compare values', targets, sources: [], history: [] }),
    /did not complete/,
  );
});

test('range-valued evidence is rejected instead of silently using its first number', () => {
  const rangeSource = {
    ...baselineSource,
    content: '2020 annual CPI inflation for all urban consumers in the United States was 2.1% to 2.5% annual average.',
  };
  const rangeClaim = claim(rangeSource, {
    citation: 1,
    value: '2.1% to 2.5%',
    unit: '%',
    period: '2020 annual',
    quote: rangeSource.content,
  });
  const result = validateTemporalEvidence([
    rangeClaim,
    claim(latestSource, { citation: 2 }),
  ], [rangeSource, latestSource], targets, referenceDate);

  assert.equal(result.verified, false);
  assert.ok(result.reasons.includes('missing_grounded_evidence:year:2020'));
  assert.equal(result.claims.length, 1);
});

test('scalar evidence values still accept grouped numbers and explicit unit suffixes', () => {
  const groupedSource = {
    ...baselineSource,
    content: '2020 annual CPI inflation for all urban consumers in the United States was 1,234.5 index points annual average.',
  };
  const groupedClaim = claim(groupedSource, {
    citation: 1,
    value: '1,234.5 index points',
    unit: 'index points',
    period: '2020 annual',
    quote: groupedSource.content,
  });
  const result = validateTemporalEvidence([
    groupedClaim,
    claim(latestSource, { citation: 2 }),
  ], [groupedSource, latestSource], targets, referenceDate);

  assert.equal(result.claims[0].numericValue, 1234.5);
  assert.equal(result.verified, false);
  assert.ok(result.reasons.includes('not_like_for_like:unit'));
});

test('a citation cannot be borrowed across another observation in the same sentence', () => {
  const result = validateTemporalEvidence([
    claim(baselineSource, { citation: 1 }),
    claim(latestSource, { citation: 2 }),
  ], [baselineSource, latestSource], targets, referenceDate);
  assert.equal(result.verified, true);

  const pairWithStoredLatest = {
    first: result.pair.first,
    second: { ...result.pair.second, evidenceType: 'conversation', sourceCitation: null },
  };
  const borrowedCitation = 'The values were 2.1% in 2020 and 3.0% in 2025 [1].';
  assert.equal(validateTemporalAnswerEvidenceMentions(borrowedCitation, pairWithStoredLatest), false);

  const attachedCitation = 'The historical value was 2.1% in 2020 [1] and the stored latest value was 3.0% in 2025.';
  assert.equal(validateTemporalAnswerEvidenceMentions(attachedCitation, pairWithStoredLatest), true);
});

