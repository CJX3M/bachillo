const sharp = require('sharp');

// The size and quality every report is stored with. The AI evaluation uses it
// too, so that it sees what the app would send.
// rotate() with no angle turns the pixels as the EXIF orientation says, which
// is needed because the JPEG output carries no EXIF.
const resizePhoto = (input) => sharp(input)
    .rotate()
    .resize({ width: 800, height: 600, fit: 'inside' })
    .jpeg({ quality: 80 })
    .toBuffer();

module.exports = { resizePhoto };
