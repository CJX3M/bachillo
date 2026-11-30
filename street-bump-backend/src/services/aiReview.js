const { PROMPT_VERSION } = require('./aiClassifier');

const DEFAULT_LIMIT = 50;
// America/Hermosillo is UTC-7 all year.
const OFFSET_MS = 7 * 60 * 60 * 1000;

// Anything that is not a whole number keeps the default: never "no limit".
function parseLimit(raw) {
    return /^\d+$/.test(raw ?? '') ? Number(raw) : DEFAULT_LIMIT;
}

// Reviews one new bump with the AI, if the admin's switch is on.
function createReviewer({ db, loadPhoto, classify, model, dailyLimit, now = () => new Date() }) {
    const settingsRef = () => db.collection('settings').doc('ai');
    const isOn = (snap) => snap.exists && snap.data().enabled === true;
    const decidedAlready = (bump) => bump.verified === true || bump.rejected === true || Boolean(bump.human);

    // Takes the bump for one paid call, or returns null if it must not be made.
    const claim = (ref) => db.runTransaction(async (tx) => {
        const day = new Date(now().getTime() - OFFSET_MS).toISOString().slice(0, 10);
        const usageRef = db.collection('aiUsage').doc(day);
        const settings = await tx.get(settingsRef());
        const snap = await tx.get(ref);
        const usage = await tx.get(usageRef);

        if (!isOn(settings) || !snap.exists) return null;
        const bump = snap.data();
        // `aiStartedAt` stops a redelivered event from paying twice.
        if (!bump.imagePath || bump.ai || bump.aiStartedAt || decidedAlready(bump)) return null;

        const count = usage.exists ? usage.data().count : 0;
        if (count >= dailyLimit) {
            console.log(`AI daily limit (${dailyLimit}) reached: bump stays pending`);
            return null;
        }
        tx.set(usageRef, { count: count + 1 });
        tx.update(ref, { aiStartedAt: now().toISOString() });
        return bump;
    });

    const save = (ref, result) => db.runTransaction(async (tx) => {
        const settings = await tx.get(settingsRef());
        const snap = await tx.get(ref);
        if (!snap.exists) return;

        const at = now().toISOString();
        const changes = { ai: { ...result, model, promptVersion: PROMPT_VERSION, at } };
        // The admin may have decided, or switched the AI off, while we were waiting.
        if (isOn(settings) && !decidedAlready(snap.data())) {
            if (result.decision === 'aprobado') Object.assign(changes, { verified: true, verifiedAt: at });
            if (result.decision === 'rechazado') changes.rejected = true;
        }
        tx.update(ref, changes);
    });

    return async function review(bumpId) {
        const ref = db.collection('bumps').doc(bumpId);
        const bump = await claim(ref);
        if (!bump) return;

        // A failure leaves the bump pending for the admin; it is not retried.
        try {
            const { result } = await classify(await loadPhoto(bump.imagePath));
            if (!result) {
                console.error(`AI gave no usable answer for bump ${bumpId}`);
                return;
            }
            await save(ref, result);
            console.log(`AI decision for bump ${bumpId}: ${result.decision}`);
        } catch (error) {
            console.error(`AI review failed for bump ${bumpId}:`, error.message);
        }
    };
}

module.exports = { createReviewer, parseLimit };
