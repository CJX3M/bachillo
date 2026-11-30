// Runs the classifier against labelled photos and reports how often it is right.
//   node scripts/evalAi.js --model claude-haiku-5-5          (says how many calls)
//   node scripts/evalAi.js --model claude-haiku-5-5 --yes    (calls the API: costs money)
// Photos live in eval-data/{aprobado,rechazado,duda}/ and are never committed.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const Anthropic = require('@anthropic-ai/sdk');
const { createClassifier, PROMPT_VERSION } = require('../src/services/aiClassifier');
const { DECISIONS, evaluate, costUsd } = require('../src/services/evalMetrics');

const DATA = path.join(__dirname, '..', 'eval-data');

function findPhotos() {
    return DECISIONS.flatMap((expected) => {
        const dir = path.join(DATA, expected);
        if (!fs.existsSync(dir)) return [];
        return fs.readdirSync(dir)
            .filter((name) => /\.(jpe?g|png)$/i.test(name))
            .map((name) => ({ expected, file: path.join(dir, name) }));
    });
}

// Same size and quality the app stores, so the test matches production.
const asUploaded = (file) => sharp(file)
    .rotate()
    .resize({ width: 800, height: 600, fit: 'inside' })
    .jpeg({ quality: 80 })
    .toBuffer();

const percent = (value) => (value === null ? 'sin datos' : `${(value * 100).toFixed(1)}%`);

async function main() {
    const args = process.argv.slice(2);
    const model = args.includes('--model') ? args[args.indexOf('--model') + 1] : 'claude-opus-5-5';
    const photos = findPhotos();

    if (!photos.length) {
        console.log(`No hay fotos en ${DATA}/{${DECISIONS.join(',')}}/`);
        return;
    }
    if (!args.includes('--yes')) {
        console.log(`Haría ${photos.length} llamadas a ${model}. Cuestan dinero: agrega --yes para ejecutarlas.`);
        return;
    }

    const classify = createClassifier({ client: new Anthropic({ timeout: 60000 }), model });
    const rows = [];
    let cost = 0;
    for (const { expected, file } of photos) {
        const name = path.relative(DATA, file);
        try {
            const { result, usage } = await classify(await asUploaded(file));
            cost += costUsd(model, usage) ?? 0;
            rows.push({ expected, got: result?.decision ?? null, name, motivo: result?.motivo ?? 'sin respuesta utilizable' });
        } catch (error) {
            rows.push({ expected, got: null, name, motivo: error.message });
        }
        console.log(`${rows.length}/${photos.length} ${name}: ${rows.at(-1).got ?? 'error'}`);
    }

    const out = evaluate(rows);
    console.log(`\nModelo ${model}, prompt ${PROMPT_VERSION}, ${out.total} fotos`);
    console.log('Filas: lo esperado. Columnas: lo que respondió.');
    console.table(out.matrix);
    console.log(`Precisión de "aprobado": ${percent(out.precisionAprobado)}`);
    console.log(`Recall de "aprobado": ${percent(out.recallAprobado)}`);
    console.log(`Respuestas "duda": ${percent(out.dudaRate)}`);
    console.log(`Errores: ${out.errores}`);
    // Priced with the requested model, even if a fallback answered some call.
    console.log(`Costo aproximado: US$${cost.toFixed(4)} (US$${(cost / out.total).toFixed(5)} por foto)`);

    const misses = rows.filter((row) => row.got !== row.expected);
    if (misses.length) {
        console.log('\nFallos:');
        for (const row of misses) console.log(`- ${row.name} → ${row.got ?? 'error'}: ${row.motivo}`);
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
