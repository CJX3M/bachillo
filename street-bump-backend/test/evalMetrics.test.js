const test = require('node:test');
const assert = require('node:assert');
const { evaluate, costUsd } = require('../src/services/evalMetrics');

const rows = (pairs) => pairs.map(([expected, got]) => ({ expected, got }));

test('builds the confusion matrix and the metrics', () => {
    const out = evaluate(rows([
        ['aprobado', 'aprobado'], ['aprobado', 'aprobado'], ['aprobado', 'aprobado'], ['aprobado', 'duda'],
        ['rechazado', 'aprobado'], ['rechazado', 'rechazado'], ['duda', 'duda'], ['rechazado', null],
    ]));
    assert.strictEqual(out.total, 8);
    assert.strictEqual(out.errores, 1);
    assert.deepStrictEqual(out.matrix, {
        aprobado: { aprobado: 3, rechazado: 0, duda: 1 },
        rechazado: { aprobado: 1, rechazado: 1, duda: 0 },
        duda: { aprobado: 0, rechazado: 0, duda: 1 },
    });
    assert.strictEqual(out.precisionAprobado, 0.75);
    assert.strictEqual(out.recallAprobado, 0.75);
    assert.strictEqual(out.dudaRate, 0.25);
});

test('has no value, not NaN, when there is nothing to divide by', () => {
    const out = evaluate(rows([['rechazado', 'rechazado']]));
    assert.strictEqual(out.precisionAprobado, null);
    assert.strictEqual(out.recallAprobado, null);
});

test('prices the tokens of each model', () => {
    const million = { input_tokens: 1e6, output_tokens: 1e6 };
    assert.strictEqual(costUsd('claude-haiku-5-5', million), 0.6);
    assert.strictEqual(costUsd('claude-opus-5-5', million), 24);
    assert.strictEqual(costUsd('otro-modelo', million), null);
});
