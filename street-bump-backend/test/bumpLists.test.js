const test = require('node:test');
const assert = require('node:assert');
const { fakeDb, fakeRes } = require('./fakeDb');

const SIGNED = 'https://storage.googleapis.com/b/bumps/1.jpg?Expires=1&Signature=x';
const PERMANENT = 'https://storage.googleapis.com/b/bumps/1.jpg';

const bump = (extra) => ({
    imageUrl: SIGNED, location: { lat: 29.07, lng: -110.95 },
    createdAt: '2025-09-08T00:00:00.000Z', verified: true, fixed: false, ...extra,
});

// The controller reads Firebase from the config module: swap it before loading.
const db = fakeDb({ approved: bump(), pending: bump({ verified: false }) });
const configPath = require.resolve('../src/config/firebase');
require.cache[configPath] = {
    id: configPath, filename: configPath, loaded: true,
    exports: { db, bucket: { name: 'b' } },
};
const controller = require('../src/controllers/bumpController');

for (const [name, query, id] of [
    ['getVerifiedBumps', {}, 'approved'],
    ['getNearbyBumps', { lat: '29.07', lng: '-110.95' }, 'approved'],
    ['getUnverifiedBumps', {}, 'pending'],
]) {
    test(`${name} replaces expired signed photo URLs`, async () => {
        const res = fakeRes();
        await controller[name]({ query }, res);
        assert.strictEqual(res.statusCode, 200);
        assert.deepStrictEqual(res.body.map((b) => [b.id, b.imageUrl]), [[id, PERMANENT]]);
    });
}

const PRIVATE = {
    ai: { decision: 'aprobado', motivo: 'Se ve una placa' }, human: { decision: 'aprobado' },
    rejected: false, aiStartedAt: 'x', imagePath: 'bumps/1.jpg',
};

for (const [name, query] of [['getVerifiedBumps', {}], ['getNearbyBumps', { lat: '29.07', lng: '-110.95' }]]) {
    test(`${name} does not expose the review fields`, async () => {
        db.docs.set('approved', bump(PRIVATE));
        const res = fakeRes();
        await controller[name]({ query }, res);
        assert.strictEqual(res.body.length, 1);
        for (const field of Object.keys(PRIVATE)) assert.ok(!(field in res.body[0]), field);
    });
}

test('getUnverifiedBumps leaves out rejected bumps and keeps the suggestion', async () => {
    db.docs.set('pending', bump({ verified: false, ai: PRIVATE.ai }));
    db.docs.set('rejected', bump({ verified: false, rejected: true }));
    const res = fakeRes();
    await controller.getUnverifiedBumps({ query: {} }, res);
    assert.deepStrictEqual(res.body.map((b) => [b.id, b.ai]), [['pending', PRIVATE.ai]]);
});
