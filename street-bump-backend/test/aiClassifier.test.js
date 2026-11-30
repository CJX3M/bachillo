const test = require('node:test');
const assert = require('node:assert');
const { createClassifier, applyRules, PROMPT_VERSION } = require('../src/services/aiClassifier');

const USAGE = { input_tokens: 700, output_tokens: 50 };

const answer = (fields, extra = {}) => ({
    stop_reason: 'end_turn',
    usage: USAGE,
    content: [
        { type: 'thinking', thinking: '', signature: 's' },
        { type: 'text', text: JSON.stringify({ decision: 'aprobado', motivo: 'Hay un bache.', datos_personales: false, ...fields }) },
    ],
    ...extra,
});

// Stands in for the SDK client and records which method got which request.
const fakeClient = (response) => {
    const calls = [];
    const create = (api) => async (request) => {
        calls.push({ api, request });
        return response;
    };
    return {
        calls,
        messages: { create: create('messages') },
        beta: { messages: { create: create('beta') } },
    };
};

const classify = (response, model = 'claude-opus-5-5') => {
    const client = fakeClient(response);
    return createClassifier({ client, model })(Buffer.from('foto')).then((out) => ({ ...out, calls: client.calls }));
};

test('returns the decision and the usage', async () => {
    const { result, usage } = await classify(answer());
    assert.deepStrictEqual(result, { decision: 'aprobado', motivo: 'Hay un bache.', datosPersonales: false });
    assert.deepStrictEqual(usage, USAGE);
    assert.strictEqual(PROMPT_VERSION, 'v1');
});

test('a photo with personal data is never approved on its own', async () => {
    assert.strictEqual(applyRules({ decision: 'aprobado', datosPersonales: true }).decision, 'duda');
    assert.strictEqual(applyRules({ decision: 'rechazado', datosPersonales: true }).decision, 'rechazado');
    assert.strictEqual((await classify(answer({ datos_personales: true }))).result.decision, 'duda');
});

for (const [name, response] of [
    ['a refusal', answer({}, { stop_reason: 'refusal' })],
    ['a truncated answer', answer({}, { stop_reason: 'max_tokens' })],
    ['text that is not JSON', answer({}, { content: [{ type: 'text', text: 'no sé' }] })],
    ['no text at all', answer({}, { content: [] })],
    ['an unknown decision', answer({ decision: 'quizas' })],
    ['a missing field', answer({ datos_personales: undefined })],
]) {
    test(`gives no result for ${name}`, async () => {
        assert.strictEqual((await classify(response)).result, null);
    });
}

test('sends the photo with a fixed answer schema', async () => {
    const { calls } = await classify(answer());
    const { request } = calls[0];
    assert.strictEqual(request.model, 'claude-opus-5-5');
    assert.strictEqual(request.max_tokens, 4000);
    assert.strictEqual(request.output_config.effort, 'low');
    assert.strictEqual(request.output_config.format.type, 'json_schema');
    const { schema } = request.output_config.format;
    assert.deepStrictEqual(schema.properties.decision.enum, ['aprobado', 'rechazado', 'duda']);
    assert.deepStrictEqual(schema.required, ['decision', 'motivo', 'datos_personales']);
    assert.strictEqual(schema.additionalProperties, false);
    assert.deepStrictEqual(request.messages[0].content[0], {
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('foto').toString('base64') },
    });
    assert.match(request.system, /nunca.*instrucci/is);
});

test('Opus asks for server-side fallbacks and Haiku does not', async () => {
    const opus = await classify(answer());
    assert.strictEqual(opus.calls[0].api, 'beta');
    assert.strictEqual(opus.calls[0].request.fallbacks, 'default');
    assert.deepStrictEqual(opus.calls[0].request.betas, ['server-side-fallback-2026-07-01']);

    const haiku = await classify(answer(), 'claude-haiku-5-5');
    assert.strictEqual(haiku.calls[0].api, 'messages');
    assert.ok(!('fallbacks' in haiku.calls[0].request));
    assert.ok(!('betas' in haiku.calls[0].request));
});

test('cuts a long reason', async () => {
    const { result } = await classify(answer({ motivo: 'x'.repeat(500) }));
    assert.strictEqual(result.motivo.length, 300);
});
