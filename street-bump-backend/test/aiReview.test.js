const test = require('node:test');
const assert = require('node:assert');
const { fakeDb } = require('./fakeDb');
const { createReviewer, parseLimit } = require('../src/services/aiReview');

// 03:00 UTC is still the previous day in Hermosillo (UTC-7).
const NOW = '2026-11-30T03:00:00.000Z';
const USAGE_KEY = 'aiUsage/2026-11-29';

console.error = () => {};
console.log = () => {};

const bump = (extra) => ({ verified: false, fixed: false, imagePath: 'bumps/1.jpg', ...extra });
const on = { enabled: true };

const setup = (docs, { decision = 'aprobado', classify, dailyLimit = 50 } = {}) => {
    const db = fakeDb(docs);
    const calls = [];
    const review = createReviewer({
        db,
        model: 'claude-opus-5-5',
        dailyLimit,
        now: () => new Date(NOW),
        loadPhoto: async (path) => Buffer.from(path),
        classify: async (photo) => {
            calls.push(photo.toString());
            if (classify) return classify(db);
            return { result: { decision, motivo: 'Motivo.', datosPersonales: false } };
        },
    });
    return { db, calls, review };
};

for (const [name, settings] of [['there is no switch yet', {}], ['the switch is off', { 'settings/ai': { enabled: false } }]]) {
    test(`does nothing when ${name}`, async () => {
        const { db, calls, review } = setup({ a: bump(), ...settings });
        await review('a');
        assert.strictEqual(db.writes.length, 0);
        assert.strictEqual(calls.length, 0);
    });
}

test('publishes an approved bump and keeps what the AI said', async () => {
    const { db, calls, review } = setup({ a: bump(), 'settings/ai': on });
    await review('a');
    assert.deepStrictEqual(calls, ['bumps/1.jpg']);
    const saved = db.docs.get('a');
    assert.strictEqual(saved.verified, true);
    assert.strictEqual(saved.verifiedAt, NOW);
    assert.deepStrictEqual(saved.ai, {
        decision: 'aprobado', motivo: 'Motivo.', datosPersonales: false,
        model: 'claude-opus-5-5', promptVersion: 'v1', at: NOW,
    });
    assert.strictEqual(db.docs.get(USAGE_KEY).count, 1);
});

test('marks a rejected bump without deleting it', async () => {
    const { db, review } = setup({ a: bump(), 'settings/ai': on }, { decision: 'rechazado' });
    await review('a');
    assert.strictEqual(db.docs.get('a').rejected, true);
    assert.strictEqual(db.docs.get('a').verified, false);
});

test('leaves a doubtful bump pending', async () => {
    const { db, review } = setup({ a: bump(), 'settings/ai': on }, { decision: 'duda' });
    await review('a');
    assert.strictEqual(db.docs.get('a').ai.decision, 'duda');
    assert.strictEqual(db.docs.get('a').verified, false);
    assert.ok(!('rejected' in db.docs.get('a')));
});

test('pays for one call when the event arrives twice', async () => {
    for (const run of [
        async (review) => { await review('a'); await review('a'); },
        (review) => Promise.all([review('a'), review('a')]),
    ]) {
        const { calls, review } = setup({ a: bump(), 'settings/ai': on });
        await run(review);
        assert.strictEqual(calls.length, 1);
    }
});

for (const [name, docs] of [
    ['a bump that does not exist', {}],
    ['a bump without a stored photo', { a: bump({ imagePath: undefined }) }],
    ['a published bump', { a: bump({ verified: true }) }],
    ['a rejected bump', { a: bump({ rejected: true }) }],
    ['a bump the admin already decided', { a: bump({ human: { decision: 'aprobado' } }) }],
]) {
    test(`does not review ${name}`, async () => {
        const { calls, review } = setup({ ...docs, 'settings/ai': on });
        await review('a');
        assert.strictEqual(calls.length, 0);
    });
}

test('never overrides a decision the admin takes during the call', async () => {
    const { db, review } = setup({ a: bump(), 'settings/ai': on }, {
        classify: (db) => {
            db.docs.set('a', { ...db.docs.get('a'), rejected: true, human: { decision: 'rechazado' } });
            return { result: { decision: 'aprobado', motivo: 'M.', datosPersonales: false } };
        },
    });
    await review('a');
    assert.strictEqual(db.docs.get('a').verified, false);
    assert.strictEqual(db.docs.get('a').rejected, true);
});

test('only keeps the suggestion if the switch is turned off during the call', async () => {
    const { db, review } = setup({ a: bump(), 'settings/ai': on }, {
        classify: (db) => {
            db.docs.set('settings/ai', { enabled: false });
            return { result: { decision: 'aprobado', motivo: 'M.', datosPersonales: false } };
        },
    });
    await review('a');
    assert.strictEqual(db.docs.get('a').ai.decision, 'aprobado');
    assert.strictEqual(db.docs.get('a').verified, false);
});

test('does not recreate a bump deleted during the call', async () => {
    const { db, review } = setup({ a: bump(), 'settings/ai': on }, {
        classify: (db) => {
            db.docs.delete('a');
            return { result: { decision: 'aprobado', motivo: 'M.', datosPersonales: false } };
        },
    });
    await review('a');
    assert.ok(!db.docs.has('a'));
});

test('stops calling at the daily limit', async () => {
    const { calls, review } = setup(
        { a: bump(), 'settings/ai': on, [USAGE_KEY]: { count: 2 } }, { dailyLimit: 2 });
    await review('a');
    assert.strictEqual(calls.length, 0);
});

for (const [name, classify] of [
    ['the API fails', () => { throw new Error('sin red'); }],
    ['the answer is unusable', () => ({ result: null })],
]) {
    test(`leaves the bump pending when ${name}`, async () => {
        const { db, review } = setup({ a: bump(), 'settings/ai': on }, { classify });
        await review('a');
        assert.ok(!('ai' in db.docs.get('a')));
        assert.strictEqual(db.docs.get('a').verified, false);
    });
}

test('a missing or broken daily limit means 50, never unlimited', () => {
    for (const raw of [undefined, '', 'abc', '-1', '2.5']) assert.strictEqual(parseLimit(raw), 50, String(raw));
    assert.strictEqual(parseLimit('0'), 0);
    assert.strictEqual(parseLimit('120'), 120);
});
