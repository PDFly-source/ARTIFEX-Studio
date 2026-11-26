import { generateFeaturePatch } from '@/lib/evolution/generatePatch';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}
const SOURCE = '<!doctype html><html><body><main><h1>Existing app</h1></main></body></html>';
const generated = '<section class="artx-ai-notice"><p>New notice</p></section><style>.artx-ai-notice{padding:1rem}</style>';

async function run() {
  let sentKey = '', sentBody = '';
  const fetcher: typeof fetch = async (_input, init) => {
    sentKey = new Headers(init?.headers).get('x-goog-api-key') || '';
    sentBody = String(init?.body || '');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: generated }] } }] }), { status: 200 });
  };
  const result = await generateFeaturePatch({ prompt: 'Add a notice banner', source: SOURCE, apiKey: 'test-key', fetcher });
  check('returns the generated feature fragment', result.snippet === generated);
  check('uses the Gemini API key header', sentKey === 'test-key');
  check('includes the feature request in context', sentBody.includes('Add a notice banner'));
  check('includes artifact source as read-only context', sentBody.includes(SOURCE));
  check('uses Gemini 2.5 Flash', result.model === 'gemini-2.5-flash');
  let emptyPrompt = false;
  try { await generateFeaturePatch({ prompt: ' ', source: SOURCE, apiKey: 'key', fetcher }); } catch { emptyPrompt = true; }
  check('rejects empty prompts before network access', emptyPrompt);
  let missingKey = false;
  try { await generateFeaturePatch({ prompt: 'Add feature', source: SOURCE, apiKey: ' ', fetcher }); } catch { missingKey = true; }
  check('rejects missing API keys before network access', missingKey);
  let emptyResponse = false;
  try {
    await generateFeaturePatch({ prompt: 'Add feature', source: SOURCE, apiKey: 'key',
      fetcher: async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }) });
  } catch { emptyResponse = true; }
  check('rejects empty model responses', emptyResponse);
  let explanationOnly = false;
  try {
    await generateFeaturePatch({ prompt: 'Add feature', source: SOURCE, apiKey: 'key',
      fetcher: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Explanation only' }] } }] }), { status: 200 }) });
  } catch { explanationOnly = true; }
  check('rejects explanation-only output', explanationOnly);
  let providerError = false;
  try {
    await generateFeaturePatch({ prompt: 'Add feature', source: SOURCE, apiKey: 'key',
      fetcher: async () => new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 }) });
  } catch (error) { providerError = (error as Error).message.includes('Invalid API key'); }
  check('surfaces provider errors', providerError);
  let oversized = false;
  try { await generateFeaturePatch({ prompt: 'Add feature', source: 'x'.repeat(50001), apiKey: 'key', fetcher }); } catch { oversized = true; }
  check('rejects oversized source before network access', oversized);
  console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
void run();
