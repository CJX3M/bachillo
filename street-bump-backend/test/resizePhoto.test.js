const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const { resizePhoto } = require('../src/services/resizePhoto');

const size = async (buffer) => {
    const { width, height, format } = await sharp(buffer).metadata();
    return [width, height, format];
};

const image = (width, height) => sharp({ create: { width, height, channels: 3, background: '#555' } });

test('fits the photo in 800x600 as JPEG', async () => {
    const photo = await image(1600, 1600).png().toBuffer();
    assert.deepStrictEqual(await size(await resizePhoto(photo)), [600, 600, 'jpeg']);
});

// The evaluation must see the same pixels the app stores.
test('does not turn the photo according to EXIF', async () => {
    const photo = await image(400, 200).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    assert.deepStrictEqual(await size(await resizePhoto(photo)), [800, 400, 'jpeg']);
});
