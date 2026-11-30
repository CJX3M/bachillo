// Review data stays with the admin: the reason may describe faces or plates.
const PRIVATE_FIELDS = ['ai', 'human', 'rejected', 'aiStartedAt', 'imagePath'];

function toPublicBump(bump) {
    const visible = { ...bump };
    for (const field of PRIVATE_FIELDS) delete visible[field];
    return visible;
}

module.exports = { toPublicBump };
