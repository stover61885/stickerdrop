// ─────────────────────────────────────────────────────────────
// StickerDrop — Node/Express + Stripe + Printful Backend
// ─────────────────────────────────────────────────────────────

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app = express();
const PORT = process.env.PORT || 3001;

const PRINTFUL_API_KEY = process.env.PRINTFUL_API_KEY;
const PRINTFUL_API = 'https://api.printful.com';

// ── Middleware ────────────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json({ limit: '10mb' }));

// ── In-memory order store ─────────────────────────────────────
const orders = [];

// ── Health check ──────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'StickerDrop backend running ✅', version: '2.0.0' });
});

// ── Printful helper ───────────────────────────────────────────
async function sendToPrintful(orderData) {
  const { customerName, customerEmail, address, items } = orderData;

  const printfulItems = items.map(item => ({
    variant_id: item.variantId || 10742, // default kiss-cut sticker variant
    quantity: item.qty,
    files: [
      {
        url: item.imageUrl, // publicly accessible image URL
        type: 'default'
      }
    ]
  }));

  const nameParts = customerName.split(' ');
  const firstName = nameParts[0] || customerName;
  const lastName = nameParts.slice(1).join(' ') || '';

  const body = {
    recipient: {
      name: customerName,
      email: customerEmail,
      address1: address,
      country_code: 'US'
    },
    items: printfulItems,
    retail_costs: {
      shipping: '3.99'
    }
  };

  const response = await fetch(`${PRINTFUL_API}/orders`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${PRINTFUL_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  const data = await response.json();

  if (!response.ok) {
    console.error('Printful error:', data);
    throw new Error(data.error?.message || 'Printful order failed');
  }

  // Confirm and submit the order so Printful starts printing
  const confirmRes = await fetch(`${PRINTFUL_API}/orders/${data.result.id}/confirm`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${PRINTFUL_API_KEY}`,
      'Content-Type': 'application/json'
    }
  });

  const confirmData = await confirmRes.json();
  console.log(`🖨️ Printful order confirmed: #${confirmData.result?.id}`);
  return confirmData.result;
}

// ── POST /create-payment-intent ───────────────────────────────
app.post('/create-payment-intent', async (req, res) => {
  try {
    const { amount, currency = 'usd', metadata = {} } = req.body;

    if (!amount || typeof amount !== 'number' || amount < 50) {
      return res.status(400).json({ error: 'Invalid amount. Must be at least 50 cents.' });
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency,
      automatic_payment_methods: { enabled: true },
      metadata: { source: 'stickerdrop', ...metadata }
    });

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error('Error creating PaymentIntent:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /submit-order ────────────────────────────────────────
// Called by frontend after successful payment.
// Sends order to Printful automatically.
app.post('/submit-order', async (req, res) => {
  try {
    const { customerName, customerEmail, address, items, paymentIntentId } = req.body;

    if (!customerName || !customerEmail || !address || !items?.length) {
      return res.status(400).json({ error: 'Missing required order fields.' });
    }

    console.log(`📦 New order from ${customerEmail} — ${items.length} item(s)`);

    // Save order locally
    const order = {
      id: paymentIntentId || `order_${Date.now()}`,
      customerName,
      customerEmail,
      address,
      items,
      status: 'processing',
      createdAt: new Date().toISOString()
    };
    orders.push(order);

    // Send to Printful
    try {
      const printfulOrder = await sendToPrintful({ customerName, customerEmail, address, items });
      order.printfulId = printfulOrder?.id;
      order.status = 'sent_to_printful';
      console.log(`✅ Order sent to Printful successfully!`);
    } catch (printfulErr) {
      console.error('Printful error (order saved locally):', printfulErr.message);
      order.status = 'printful_error';
      order.error = printfulErr.message;
    }

    res.json({ success: true, orderId: order.id, status: order.status });
  } catch (err) {
    console.error('Submit order error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /webhook ─────────────────────────────────────────────
app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook error:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'payment_intent.succeeded') {
    const pi = event.data.object;
    console.log(`✅ Payment succeeded: ${pi.id} — $${(pi.amount / 100).toFixed(2)}`);
  }

  if (event.type === 'payment_intent.payment_failed') {
    const pi = event.data.object;
    console.warn(`❌ Payment failed: ${pi.id}`);
  }

  res.json({ received: true });
});

// ── GET /orders ───────────────────────────────────────────────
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
  console.log(`   Stripe: ${process.env.STRIPE_SECRET_KEY?.startsWith('sk_live') ? '🟢 LIVE' : '🟡 TEST'}`);
  console.log(`   Printful: ${PRINTFUL_API_KEY ? '🟢 Connected' : '🔴 No API key'}\n`);
});
