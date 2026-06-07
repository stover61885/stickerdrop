# StickerDrop 🎨

A full-stack custom sticker store — customers design, upload, or choose from a gallery, then check out securely via Stripe.

---

## Project Structure

```
stickerdrop/
├── frontend/
│   └── index.html        ← The entire storefront (single HTML file)
└── backend/
    ├── server.js          ← Node/Express + Stripe API server
    ├── package.json
    ├── .env.example       ← Copy to .env and fill in your keys
    └── README.md
```

---

## Quick Start

### 1. Get your Stripe keys
1. Create a free account at https://stripe.com
2. Go to **Developers → API keys**
3. Copy your **Publishable key** (`pk_test_...`) and **Secret key** (`sk_test_...`)

### 2. Set up the backend
```bash
cd backend
npm install
cp .env.example .env
# Edit .env and paste your STRIPE_SECRET_KEY
node server.js
```
Backend runs at `http://localhost:3001`

### 3. Configure the frontend
Open `frontend/index.html` and replace these two lines near the top of the `<script>` tag:
```js
const STRIPE_PUBLISHABLE_KEY = 'pk_test_YOUR_PUBLISHABLE_KEY_HERE';
const BACKEND_URL = 'http://localhost:3001';
```

### 4. Open the store
Open `frontend/index.html` in your browser (or use Live Server in VS Code).

---

## Features

| Feature | Details |
|---|---|
| Design Studio | Freehand drawing, image upload (PNG/JPG/SVG), text overlay |
| Sticker shapes | Circle, Rectangle |
| Sizes | 2×2, 3×3, 4×4, 6×6 inches |
| Gallery | 12 pre-made designs, instantly orderable |
| Cart | Multi-item, remove items, live totals |
| Checkout | Real Stripe Payment Element (cards, Apple Pay, Google Pay) |
| Webhooks | `/webhook` handles `payment_intent.succeeded` |
| Orders | In-memory store (swap for a real DB) |

---

## Deployment

### Frontend
Any static host works:
- **Netlify**: drag & drop the `frontend/` folder at app.netlify.com
- **Vercel**: `vercel --prod` from the frontend folder
- **GitHub Pages**: push `frontend/index.html` to a repo

After deploying, update `BACKEND_URL` in `index.html` to your live backend URL.

### Backend
- **Railway**: Connect your GitHub repo, set env vars in the dashboard
- **Render**: Create a new Web Service, set the root to `backend/`
- **Fly.io**: `fly launch` from the backend folder

After deploying, update `FRONTEND_URL` in your `.env` to your live frontend URL.

### Stripe Webhooks (production)
1. Go to Stripe Dashboard → **Developers → Webhooks**
2. Add endpoint: `https://your-backend.com/webhook`
3. Select events: `payment_intent.succeeded`, `payment_intent.payment_failed`
4. Copy the **Signing secret** → paste as `STRIPE_WEBHOOK_SECRET` in your `.env`

---

## Going Further

### Add a real database
Replace the in-memory `orders` array in `server.js` with:
- **Supabase** (Postgres, free tier): https://supabase.com
- **MongoDB Atlas** (free tier): https://mongodb.com/atlas
- **PlanetScale** (MySQL): https://planetscale.com

### Add print fulfillment
After a successful payment in the webhook handler, call a print API:
- **Printful API**: https://developers.printful.com
- **Sticker Mule API**: https://www.stickermule.com/api

### Add email confirmation
In the webhook handler, send a receipt with:
- **SendGrid**: https://sendgrid.com
- **Postmark**: https://postmarkapp.com
- **Resend**: https://resend.com

### Go live
1. Switch Stripe keys from `pk_test_` / `sk_test_` → `pk_live_` / `sk_live_`
2. Update your webhook endpoint to use the live signing secret
3. Done!

---

## Test Cards (Stripe test mode)

| Card | Result |
|---|---|
| `4242 4242 4242 4242` | ✅ Payment succeeds |
| `4000 0000 0000 9995` | ❌ Payment declined |
| `4000 0025 0000 3155` | 🔐 Requires 3D Secure |

Use any future expiry date and any 3-digit CVC.
