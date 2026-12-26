const express = require('express');
const jwt = require('jsonwebtoken');
const { createProxyMiddleware } = require('http-proxy-middleware');
const app = express();
const cfg = require('./common')(app, 'gateway');
const SECRET = process.env.JWT_SECRET;

app.use(express.static('public'));

// Compte de démonstration
app.post('/login', express.json(), (req, res) => {
  const { username, password } = req.body || {};
  if (username !== 'admin' || password !== 'admin') return res.status(401).json({ erreur: 'Identifiants invalides' });
  res.json({ token: jwt.sign({ sub: username }, SECRET, { expiresIn: cfg.jwtExpiration }) });
});

const auth = (req, res, next) => {
  try {
    jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET);
    next();
  } catch { res.status(401).json({ erreur: 'Token manquant ou invalide' }); }
};

async function discover(nom) {
  const liste = await (await fetch(`http://consul:8500/v1/health/service/${nom}?passing=true`)).json();
  if (!liste.length) throw new Error(`${nom} indisponible`);
  return `http://${liste[0].Service.Address}:${liste[0].Service.Port}`;
}

for (const [route, service] of [['/produits', 'produit-service'], ['/commandes', 'commande-service'], ['/clients', 'client-service'], ['/paiements', 'paiement-service']]) {
  app.use(route, auth, createProxyMiddleware({
    router: () => discover(service),
    pathRewrite: path => route + path,
    proxyTimeout: 15000
  }));
}
app.use((err, req, res, next) => res.status(503).json({ erreur: err.message }));
app.listen(3000);
