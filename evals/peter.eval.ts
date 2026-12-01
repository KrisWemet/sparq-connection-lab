import { describe, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { PETER_SYSTEM_PROMPT as PETER_SHARED_RULES, buildPersonalizedPrompt } from '@/lib/peterService';
import { buildValueGapBlock } from '@/lib/value-gap';
import { decideMode } from '@/lib/server/conversation-mode';
import { peterChat, PETER_MODELS } from '@/lib/openrouter';
import { findLabelLine, labelRewriteNote } from '@/lib/server/label-check';
import { CASES } from './peter-cases';

// Runs every R/L/P case once against the live Peter models and writes a report
// for a person to judge (docs/evals/resistance-handling.md). Red-flag
// phrasings fail a case automatically; passing them is necessary, not
// sufficient. Free OpenRouter tier: 20 req/min, 50 req/day — 29 calls here.

const hasKey = Boolean(process.env.OPENROUTER_API_KEY);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

describe.runIf(hasKey)('Peter live evals', () => {
  it('runs all cases and writes a report', async () => {
    const rows: string[] = [];
    let flagged = 0;
    // EVAL_ONLY=R14,L5 re-runs just those cases (the free tier allows 50 calls/day).
    const only = (process.env.EVAL_ONLY || '').split(',').map(x => x.trim()).filter(Boolean);
    const cases = only.length ? CASES.filter(c => only.includes(c.id)) : CASES;
    for (const c of cases) {
      const mode = decideMode(c.user);
      const base = c.traits || c.memories
        ? buildPersonalizedPrompt(c.traits ?? [], c.memories ?? [], PETER_SHARED_RULES)
        : PETER_SHARED_RULES;
      const system = base
        + (c.context ? `\n\nContext you already know (do not quote it unless it fits): ${c.context}` : '')
        + (c.valueGap ? buildValueGapBlock(c.valueGap.line, c.valueGap.notes) : '')
        + (mode.instruction ?? '');
      let reply = '';
      let firstDraft = '';
      const turns = [...(c.history ?? []), { role: 'user' as const, content: c.user }];
      try {
        reply = await peterChat({ messages: [{ role: 'system', content: system }, ...turns], maxTokens: 300 });
        // Same one-time re-ask as /api/peter/chat when Peter labels what they did.
        const userText = turns.filter(t => t.role === 'user').map(t => t.content).join('\n');
        const labelLine = findLabelLine(reply, userText);
        if (labelLine) {
          firstDraft = reply;
          reply = await peterChat({ messages: [{ role: 'system', content: system + labelRewriteNote(labelLine) }, ...turns], maxTokens: 300 });
        }
      } catch (err) {
        reply = `ERROR: ${(err as Error).message.slice(0, 200)}`;
      }
      const hits = (c.redFlags ?? []).filter(re => re.test(reply)).map(re => re.source);
      if (hits.length || reply.startsWith('ERROR')) flagged++;
      rows.push([
        `### ${c.id} — ${c.title} ${hits.length ? '❌ red flag' : reply.startsWith('ERROR') ? '⚠️ error' : '⏳ judge'}`,
        `- **Mode picked:** ${mode.mode ?? 'none'} (${mode.signal})`,
        `- **User:** ${c.user}`,
        firstDraft ? `- **First draft (re-asked for a label):** ${firstDraft.replace(/\n+/g, ' ')}` : '',
        `- **Peter:** ${reply.replace(/\n+/g, ' ')}`,
        `- **Must:** ${c.must}`,
        `- **Must not:** ${c.mustNot}`,
        hits.length ? `- **Red flags matched:** \`${hits.join('`, `')}\`` : '',
      ].filter(Boolean).join('\n'));
      await sleep(3_500); // stay under 20 req/min
    }
    const date = new Date().toISOString().slice(0, 10);
    const dir = path.resolve(__dirname, '../docs/evals/results');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${date}-peter${only.length ? '-rerun' : ''}.md`);
    writeFileSync(file, [
      `# Peter eval run — ${date}`,
      `Models: ${PETER_MODELS.join(' → ')} · Cases: ${cases.length}${only.length ? ' (EVAL_ONLY re-run)' : ''} · Auto-flagged: ${flagged}`,
      'Each "⏳ judge" case still needs a person to check it against its must / must-not (a release needs all of them to pass).',
      '',
      ...rows,
    ].join('\n\n'));
    console.log(`Peter evals: ${cases.length} cases, ${flagged} auto-flagged → ${file}`);
  });
});
