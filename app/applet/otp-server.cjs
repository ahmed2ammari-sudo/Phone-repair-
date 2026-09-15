const express = require('express');
const admin = require('firebase-admin');

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
}

admin.initializeApp({
  projectId: 'gen-lang-client-0668743470'
});

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

const otpStore = new Map();

async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autorisation manquante ou invalide' });
  }
  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Non autorisé' });
  }
}

app.post('/api/otp/request', verifyToken, async (req, res) => {
  const uid = req.user.uid;
  const email = req.user.email;
  
  if (!email) {
    return res.status(400).json({ error: 'Aucun email associé à ce compte' });
  }

  const existingRecord = otpStore.get(uid);
  if (existingRecord) {
    const timeSinceLastRequest = Date.now() - existingRecord.lastRequestedAt;
    if (timeSinceLastRequest < 60000) {
      return res.status(429).json({ 
        error: 'Veuillez patienter 60 secondes avant de demander un nouveau code.' 
      });
    }
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = Date.now() + 10 * 60 * 1000;
  const lastRequestedAt = Date.now();

  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  if (RESEND_API_KEY) {
    try {
      // Using native fetch to avoid adding the resend package dependency
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: 'onboarding@resend.dev',
          to: email,
          subject: 'Votre code de vérification DEVICIO',
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Bienvenue sur DEVICIO</h2>
              <p>Votre code de vérification est :</p>
              <h1 style="font-size: 32px; letter-spacing: 5px; color: #4f46e5;">${code}</h1>
              <p>Ce code expirera dans 10 minutes. Ne le partagez avec personne.</p>
            </div>
          `
        })
      });

      if (!response.ok) {
        return res.status(500).json({ error: 'Erreur lors de l\'envoi de l\'e-mail' });
      }
    } catch (err) {
      return res.status(500).json({ error: 'Erreur lors de l\'envoi de l\'e-mail' });
    }
  } else {
    // If running completely local without API Key, fail securely rather than storing a silent OTP.
    return res.status(500).json({ error: 'Configuration du serveur de messagerie manquante' });
  }

  // Only store the OTP if email successfully sent
  otpStore.set(uid, { code, expiresAt, attempts: 0, lastRequestedAt });

  res.json({ success: true, message: 'OTP envoyé' });
});

app.post('/api/otp/verify', verifyToken, async (req, res) => {
  const uid = req.user.uid;
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({ error: 'Le code est requis' });
  }

  const record = otpStore.get(uid);

  if (!record) {
    return res.status(400).json({ error: 'Aucun code demandé ou code expiré' });
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(uid);
    return res.status(400).json({ error: 'Le code a expiré' });
  }

  if (record.attempts >= 5) {
    otpStore.delete(uid);
    return res.status(400).json({ error: 'Trop de tentatives échouées. Demandez un nouveau code.' });
  }

  if (record.code !== code) {
    record.attempts += 1;
    otpStore.set(uid, record);
    return res.status(400).json({ error: 'Code invalide' });
  }

  otpStore.delete(uid);
  
  try {
    await admin.auth().updateUser(uid, { emailVerified: true });
    res.json({ success: true, message: 'Email vérifié avec succès' });
  } catch (error) {
    res.status(500).json({ error: 'Erreur lors de la validation du compte' });
  }
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`OTP Server running on http://localhost:${PORT}`);
});
