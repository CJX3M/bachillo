const test = require('node:test');
const assert = require('node:assert');
const { fakeDb, fakeRes } = require('./fakeDb');
const { createModerationController } = require('../src/controllers/moderationController');

const NOW = '2026-11-30T18:00:00.000Z';
const SIGNED = 'https://storage.googleapis.com/b/bumps/1.jpg?Expires=1&Signature=x';
const PERMANENT = 'https://storage.googleapis.com/b/bumps/1.jpg';

const bump = (extra) => ({
    imageUrl: SIGNED, createdAt: '2026-11-29T00:00:00.000Z', verified: false, fixed: false, ...extra,
});
const ai = (decision) => ({ decision, motivo: 'm' });
const human = (decision) => ({ decision, at: NOW });

const setup = (docs) => {
    const db = fakeDb(docs);
    return { db, controller: createModerationController({ db, bucketName: 'b', now: () => new Date(NOW) }) };
};

const call = async (handler, req = {}) => {
    const res = fakeRes();
    await handler(req, res);
    return res;
};

test('verify publishes the bump and records the human decision', async () => {
    const { db, controller } = setup({ a: bump({ rejected: true }) });
    const res = await call(controller.verify, { params: { id: 'a' } });
    assert.strictEqual(res.statusCode, 200);
    const saved = db.docs.get('a');
    assert.strictEqual(saved.verified, true);
    assert.strictEqual(saved.rejected, false);
    assert.strictEqual(saved.verifiedAt, NOW);
    assert.deepStrictEqual(saved.human, human('aprobado'));
});

test('verify keeps the verifiedAt of an already published bump', async () => {
    const { db, controller } = setup({ a: bump({ verified: true, verifiedAt: 'antes' }) });
    await call(controller.verify, { params: { id: 'a' } });
    assert.strictEqual(db.docs.get('a').verifiedAt, 'antes');
    assert.deepStrictEqual(db.docs.get('a').human, human('aprobado'));
});

test('reject keeps the document and takes it off the public lists', async () => {
    const { db, controller } = setup({ a: bump({ verified: true }) });
    const res = await call(controller.reject, { params: { id: 'a' } });
    assert.strictEqual(res.statusCode, 200);
    const saved = db.docs.get('a');
    assert.strictEqual(saved.verified, false);
    assert.strictEqual(saved.rejected, true);
    assert.deepStrictEqual(saved.human, human('rechazado'));
});

test('verify and reject answer 404 for a bump that does not exist', async () => {
    const { db, controller } = setup({});
    for (const handler of [controller.verify, controller.reject]) {
        const res = await call(handler, { params: { id: 'no' } });
        assert.strictEqual(res.statusCode, 404);
    }
    assert.strictEqual(db.writes.length, 0);
});

test('listRejected returns rejected bumps, newest first, with permanent photos', async () => {
    const { controller } = setup({
        old: bump({ rejected: true, createdAt: '2026-11-01T00:00:00.000Z' }),
        recent: bump({ rejected: true }),
        pending: bump(),
    });
    const res = await call(controller.listRejected);
    assert.deepStrictEqual(res.body.map((b) => [b.id, b.imageUrl]), [['recent', PERMANENT], ['old', PERMANENT]]);
});

test('listAiApproved returns published bumps nobody has reviewed', async () => {
    const { controller } = setup({
        unseen: bump({ verified: true, ai: ai('aprobado') }),
        seen: bump({ verified: true, ai: ai('aprobado'), human: human('aprobado') }),
        waiting: bump({ ai: ai('aprobado') }),
        manual: bump({ verified: true }),
    });
    const res = await call(controller.listAiApproved);
    assert.deepStrictEqual(res.body.map((b) => b.id), ['unseen']);
});

test('aiStats compares the AI with the human where both decided', async () => {
    const { controller } = setup({
        a: bump({ ai: ai('aprobado'), human: human('aprobado') }),
        b: bump({ ai: ai('aprobado'), human: human('rechazado') }),
        c: bump({ ai: ai('rechazado'), human: human('rechazado') }),
        d: bump({ ai: ai('rechazado'), human: human('aprobado') }),
        e: bump({ ai: ai('duda'), human: human('aprobado') }),
        onlyAi: bump({ ai: ai('aprobado') }),
        onlyHuman: bump({ human: human('aprobado') }),
    });
    const res = await call(controller.aiStats);
    assert.deepStrictEqual(res.body, {
        total: 5,
        duda: 1,
        aprobado: { coincide: 1, difiere: 1 },
        rechazado: { coincide: 1, difiere: 1 },
    });
});

test('the AI switch is off until someone turns it on', async () => {
    const { db, controller } = setup({});
    assert.deepStrictEqual((await call(controller.getSettings)).body, { enabled: false });

    const res = await call(controller.setSettings, { body: { enabled: true } });
    assert.deepStrictEqual(res.body, { enabled: true });
    assert.deepStrictEqual(db.docs.get('settings/ai'), { enabled: true, updatedAt: NOW });
    assert.deepStrictEqual((await call(controller.getSettings)).body, { enabled: true });
});

test('the AI switch only accepts a boolean', async () => {
    const { db, controller } = setup({});
    for (const body of [{ enabled: 'true' }, {}, undefined]) {
        assert.strictEqual((await call(controller.setSettings, { body })).statusCode, 400);
    }
    assert.strictEqual(db.writes.length, 0);
});
