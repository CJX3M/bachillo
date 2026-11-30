const { permanentPhotoUrl } = require('../services/photoUrl');

// Admin side of the review: human decisions, AI results and the AI switch.
function createModerationController({ db, bucketName, now = () => new Date() }) {
    const bumps = () => db.collection('bumps');
    const settingsRef = () => db.collection('settings').doc('ai');

    const handle = (name, fn) => async (req, res) => {
        try {
            await fn(req, res);
        } catch (error) {
            console.error(`Error in ${name}:`, error);
            res.status(500).json({ error: 'Failed to process request' });
        }
    };

    // Applies a human decision. Read and write together so the AI cannot slip in between.
    const decide = (decision, changesFor) => async (req, res) => {
        const ref = bumps().doc(req.params.id);
        const found = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) return false;
            const at = now().toISOString();
            tx.update(ref, { ...changesFor(snap.data(), at), human: { decision, at } });
            return true;
        });
        if (!found) return res.status(404).json({ error: 'Bump not found' });
        res.json({ id: req.params.id, decision });
    };

    // Newest first, sorted here so no composite Firestore index is needed.
    const listed = (snapshot, keep = () => true) => snapshot.docs
        .map((doc) => {
            const data = doc.data();
            return { id: doc.id, ...data, imageUrl: permanentPhotoUrl(data.imageUrl, bucketName) };
        })
        .filter(keep)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    return {
        verify: handle('verify', decide('aprobado', (data, at) => ({
            verified: true,
            rejected: false,
            // The daily report counts by this date: confirming must not move it.
            verifiedAt: data.verified && data.verifiedAt ? data.verifiedAt : at,
        }))),

        reject: handle('reject', decide('rechazado', () => ({ verified: false, rejected: true }))),

        listRejected: handle('listRejected', async (req, res) => {
            res.json(listed(await bumps().where('rejected', '==', true).get()));
        }),

        listAiApproved: handle('listAiApproved', async (req, res) => {
            const snapshot = await bumps().where('ai.decision', '==', 'aprobado').get();
            res.json(listed(snapshot, (bump) => bump.verified === true && !bump.human));
        }),

        aiStats: handle('aiStats', async (req, res) => {
            const snapshot = await bumps().where('human.decision', 'in', ['aprobado', 'rechazado']).get();
            const stats = {
                total: 0,
                duda: 0,
                aprobado: { coincide: 0, difiere: 0 },
                rechazado: { coincide: 0, difiere: 0 },
            };
            snapshot.docs.forEach((doc) => {
                const { ai, human } = doc.data();
                if (!ai) return;
                stats.total += 1;
                if (ai.decision === 'duda') stats.duda += 1;
                else stats[ai.decision][ai.decision === human.decision ? 'coincide' : 'difiere'] += 1;
            });
            res.json(stats);
        }),

        getSettings: handle('getSettings', async (req, res) => {
            const snap = await settingsRef().get();
            res.json({ enabled: snap.exists && snap.data().enabled === true });
        }),

        setSettings: handle('setSettings', async (req, res) => {
            const enabled = req.body?.enabled;
            if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be a boolean' });
            await settingsRef().set({ enabled, updatedAt: now().toISOString() });
            res.json({ enabled });
        }),
    };
}

module.exports = { createModerationController };
