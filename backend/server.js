// ─────────────────────────────────────────────────────────────
// StickerDrop — Node/Express + Stripe Backend
// ─────────────────────────────────────────────────────────────
// Setup:
//   1. npm install
//   2. Copy .env.example to .env and fill in your Stripe keys
//   3. node server.js
// ─────────────────────────────────────────────────────────────

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ────────────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json({ limit: '10mb' })); // large limit for base64 sticker images

// ── In-memory order store (replace with a real DB in production) ──
const orders = [];

// ── Health check ──────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'StickerDrop backend running ✅', version: '1.0.0' });
});

// ── POST /create-payment-intent ───────────────────────────────
// Called by the frontend when the customer opens checkout.
// Returns a clientSecret used to render the Stripe Payment Element.
app.post('/create-payment-intent', async (req, res) => {
  try {
    const { amount, currency = 'usd', metadata = {} } = req.body;

    if (!amount || typeof amount !== 'number' || amount < 50) {
      return res.status(400).json({ error: 'Invalid amount. Must be at least 50 cents.' });
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount,           // in cents, e.g. 799 = $7.99
      currency,
      automatic_payment_methods: { enabled: true },
      metadata: {
        source: 'stickerdrop',
        ...metadata,
      },
    });

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error('Error creating PaymentIntent:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /webhook ─────────────────────────────────────────────
// Stripe sends events here after payment succeeds/fails.
// In production: set your webhook endpoint in the Stripe dashboard
// and set STRIPE_WEBHOOK_SECRET in your .env.
app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  switch (event.type) {
    case 'payment_intent.succeeded': {
      const pi = event.data.object;
      console.log(`✅ Payment succeeded: ${pi.id} — $${(pi.amount / 100).toFixed(2)}`);

      // Save order to your DB here. Example:
      orders.push({
        id: pi.id,
        amount: pi.amount,
        currency: pi.currency,
        email: pi.receipt_email,
        status: 'paid',
        createdAt: new Date().toISOString(),
        metadata: pi.metadata,
      });

      // TODO: Trigger print fulfillment (Printful, Sticker Mule, etc.)
      // await sendToPrintFulfillment(pi);

      // TODO: Send confirmation email (SendGrid, Postmark, etc.)
      // await sendConfirmationEmail(pi.receipt_email, pi);

      break;
    }

    case 'payment_intent.payment_failed': {
      const pi = event.data.object;
      console.warn(`❌ Payment failed: ${pi.id}`);
      break;
    }

    default:
      console.log(`Unhandled event type: ${event.type}`);
  }

  res.json({ received: true });
});

// ── GET /orders ───────────────────────────────────────────────
// Simple admin endpoint to view orders.
// Protect this with auth middleware in production!
app.get('/orders', (req, res) => {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== process.env.ADMIN_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json({ count: orders.length, orders });
});

// ── Start server ──────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 StickerDrop backend running on http://localhost:${PORT}`);
  console.log(`   Stripe mode: ${process.env.STRIPE_SECRET_KEY?.startsWith('sk_live') ? '🟢 LIVE' : '🟡 TEST'}\n`);
});
