const { onRequest } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const Anthropic = require('@anthropic-ai/sdk');
const express = require('express');
const corsMiddleware = require('./src/config/cors');
const bumpRoutes = require('./src/routes/bumps');
const adminRoutes = require('./src/routes/admin');
const { createReportHandler } = require('./src/controllers/reportController');
const { createReverseGeocoder } = require('./src/services/serverGeocoding');
const { createClassifier } = require('./src/services/aiClassifier');
const { createReviewer, parseLimit } = require('./src/services/aiReview');
const { db, bucket } = require('./src/config/firebase');

const app = express();

app.use(corsMiddleware);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

// Public page with the bumps approved yesterday (Hosting rewrites /bachesNuevos here)
app.get('/bachesNuevos', createReportHandler({
  db,
  reverseGeocode: createReverseGeocoder({ apiKey: process.env.LOCATIONIQ_SERVER_KEY }),
  baseUrl: process.env.PUBLIC_BASE_URL || 'https://bachillo-v1.web.app',
  bucketName: bucket.name,
}));

// Routes
app.use('/bumps', bumpRoutes);
app.use('/admin', adminRoutes);
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Export only v2 function
exports.api = onRequest({
  memory: '1GiB',
  timeoutSeconds: 300,
  minInstances: 0,
  concurrency: 80,
  cors: true
}, app);

// AI review of each new report. It runs apart from the request, so whoever
// reports does not wait for it. The key is a Functions secret.
const anthropicKey = defineSecret('ANTHROPIC_API_KEY');

exports.reviewBump = onDocumentCreated({
  document: 'bumps/{bumpId}',
  region: 'us-central1',
  secrets: [anthropicKey],
  memory: '512MiB',
  timeoutSeconds: 120,
  maxInstances: 5
}, async (event) => {
  const model = process.env.AI_MODEL || 'claude-opus-5-5';
  // Created here: the secret only exists while the function runs.
  const client = new Anthropic({ timeout: 30000, maxRetries: 2 });
  const review = createReviewer({
    db,
    model,
    dailyLimit: parseLimit(process.env.AI_DAILY_LIMIT),
    loadPhoto: async (path) => (await bucket.file(path).download())[0],
    classify: createClassifier({ client, model }),
  });
  await review(event.params.bumpId);
});
