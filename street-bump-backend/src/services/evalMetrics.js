const DECISIONS = ['aprobado', 'rechazado', 'duda'];

// USD per million tokens.
const PRICES = {
    'claude-opus-5-5': { input: 4, output: 20 },
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

// `rows`: {expected, got}; `got` is null when there was no usable answer.
function evaluate(rows) {
    const matrix = Object.fromEntries(DECISIONS.map((expected) =>
        [expected, Object.fromEntries(DECISIONS.map((got) => [got, 0]))]));
    let errores = 0;
    for (const { expected, got } of rows) {
        if (got === null) errores += 1;
        else matrix[expected][got] += 1;
    }

    const ratio = (part, whole) => (whole ? part / whole : null);
    const predicted = DECISIONS.reduce((sum, expected) => sum + matrix[expected].aprobado, 0);
    const actual = rows.filter((row) => row.expected === 'aprobado').length;

    return {
        total: rows.length,
        matrix,
        // Of what it would publish, how much deserved it.
        precisionAprobado: ratio(matrix.aprobado.aprobado, predicted),
        // Of what deserved publishing, how much it published.
        recallAprobado: ratio(matrix.aprobado.aprobado, actual),
        dudaRate: ratio(DECISIONS.reduce((sum, expected) => sum + matrix[expected].duda, 0), rows.length),
        errores,
    };
}

// null for a model without a known price.
function costUsd(model, usage) {
    const price = PRICES[model];
    if (!price) return null;
    return (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
}

module.exports = { DECISIONS, evaluate, costUsd };
