// Minimal in-memory stand-in for the parts of Firestore the backend uses.
const OPS = {
    '==': (a, b) => a === b,
    '>=': (a, b) => a !== undefined && a >= b,
    '<': (a, b) => a !== undefined && a < b,
    in: (a, b) => b.includes(a),
};

// "human.decision" reads data.human.decision.
const read = (data, path) => path.split('.').reduce((value, key) => value?.[key], data);

// Documents of `bumps` are keyed by id; any other collection by "name/id".
function fakeDb(docsById = {}) {
    const docs = new Map(Object.entries(docsById).map(([id, data]) => [id, { ...data }]));
    const writes = [];

    const collection = (name) => {
        const prefix = name === 'bumps' ? '' : `${name}/`;
        const inCollection = (key) => (prefix ? key.startsWith(prefix) : !key.includes('/'));

        const ref = (id) => {
            const key = `${prefix}${id}`;
            const snapshot = () => ({
                id,
                exists: docs.has(key),
                data: () => (docs.has(key) ? { ...docs.get(key) } : undefined),
            });
            return {
                get: async () => snapshot(),
                set: async (data) => {
                    writes.push({ id: key, changes: data });
                    docs.set(key, { ...data });
                },
                update: async (changes) => {
                    writes.push({ id: key, changes });
                    docs.set(key, { ...docs.get(key), ...changes });
                },
            };
        };

        const query = (filters) => ({
            where: (field, op, value) => query([...filters, [field, op, value]]),
            orderBy: () => query(filters),
            get: async () => {
                const snaps = await Promise.all([...docs.keys()]
                    .filter((key) => inCollection(key)
                        && filters.every(([field, op, value]) => OPS[op](read(docs.get(key), field), value)))
                    .map((key) => ref(key.slice(prefix.length)).get()));
                return { docs: snaps, forEach: (fn) => snaps.forEach(fn) };
            },
        });

        return { ...query([]), doc: ref };
    };

    // One transaction at a time, which is what Firestore guarantees to the caller.
    let queue = Promise.resolve();
    const runTransaction = (fn) => {
        const result = queue.then(() => fn({
            get: (docRef) => docRef.get(),
            set: (docRef, data) => docRef.set(data),
            update: (docRef, changes) => docRef.update(changes),
        }));
        queue = result.catch(() => {});
        return result;
    };

    return { docs, writes, collection, runTransaction };
}

// Express `res` double that records what the handler sent.
function fakeRes() {
    return {
        statusCode: 200,
        headers: {},
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        set(name, value) { this.headers[name] = value; return this; },
        json(body) { this.body = body; return this; },
        send(body) { this.body = body; return this; },
    };
}

module.exports = { fakeDb, fakeRes };
