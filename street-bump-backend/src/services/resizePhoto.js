const sharp = require('sharp');

// The size and quality every report is stored with. The AI evaluation uses it
// too, so that it sees what the app would send.
const resizePhoto = (input) => sharp(input)
    .resize({ width: 800, height: 600, fit: 'inside' })
    .jpeg({ quality: 80 })
    .toBuffer();

module.exports = { resizePhoto };
