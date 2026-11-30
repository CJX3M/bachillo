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

// Phones store the sensor pixels and say in EXIF how to turn them. The output
// has no EXIF, so the pixels themselves must be upright.
test('turns the photo according to EXIF', async () => {
    // Left half red, right half blue; orientation 6 means "turn 90° clockwise",
    // so upright it is red on top and blue at the bottom.
    const red = await image(200, 200).composite([{
        input: { create: { width: 200, height: 200, channels: 3, background: '#f00' } },
    }]).png().toBuffer();
    const photo = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#00f' } })
        .composite([{ input: red, left: 0, top: 0 }])
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();

    const output = await resizePhoto(photo);
    assert.deepStrictEqual(await size(output), [300, 600, 'jpeg']);

    const { data, info } = await sharp(output).raw().toBuffer({ resolveWithObject: true });
    const isRed = (x, y) => {
        const i = (y * info.width + x) * info.channels;
        return data[i] > data[i + 2];
    };
    assert.strictEqual(isRed(150, 100), true, 'top should be red');
    assert.strictEqual(isRed(150, 500), false, 'bottom should be blue');
});
