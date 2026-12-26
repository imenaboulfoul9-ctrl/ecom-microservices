const express = require('express');
const mongoose = require('mongoose');
const CircuitBreaker = require('opossum');
const app = express();
app.use(express.json());
const cfg = require('./common')(app, 'commande-service');

const Commande = mongoose.model('Commande', new mongoose.Schema(
  { clientId: String, produitId: String, quantite: Number, total: Number, statut: { type: String, default: 'CREEE' } }, { timestamps: true }));
// Enregistrement dans Consul (répété : survit à un redémarrage de Consul)
const register = () => fetch('http://consul:8500/v1/agent/service/register', {
  method: 'PUT',
  body: JSON.stringify({ Name: 'commande-service', ID: 'commande-service', Address: 'commande-service', Port: 3000,
    Check: { HTTP: 'http://commande-service:3000/health', Interval: '5s' } })
}).catch(e => console.error('Consul indisponible:', e.message));

const erreur = (status, message) => Object.assign(new Error(message), { status });

// Appel REST : découverte + timeout + retry
async function appel(service, path, options = {}, essais = 1) {
  for (let i = 1; ; i++) {
    try {
      const liste = await (await fetch('http://consul:8500/v1/health/service/' + service + '?passing=true',
        { signal: AbortSignal.timeout(1000) })).json();
      if (!liste.length) throw erreur(503, `${service} indisponible`);
      const { Address, Port } = liste[0].Service;
      const r = await fetch(`http://${Address}:${Port}${path}`,
        { ...options, signal: AbortSignal.timeout(cfg.timeoutMs) });
      const data = await r.json();
      if (!r.ok) throw erreur(r.status, data.erreur);
      return data;
    } catch (e) {
      if (e.status < 500) throw e;
      if (i >= essais) throw erreur(503, `${service} indisponible`);
      await new Promise(ok => setTimeout(ok, 300 * i));
    }
  }
}

// Un circuit breaker par service : les erreurs 4xx (métier) ne l'ouvrent pas
const breakers = {};
const appelProtege = (service, ...args) => {
  breakers[service] ??= new CircuitBreaker(appel, {
    timeout: 12000, errorThresholdPercentage: 50, volumeThreshold: 3, resetTimeout: 10000,
    errorFilter: e => e.status < 500
  });
  return breakers[service].fire(service, ...args).catch(e => {
    throw e.status ? e : erreur(503, `${service} indisponible (circuit ouvert)`);
  });
};

// Événement reçu de paiement-service
require('./events')(({ commandeId }) => Commande.findByIdAndUpdate(commandeId, { statut: 'PAYEE' }));

app.get('/commandes', async (req, res) => res.json(await Commande.find()));
app.get('/commandes/:id', async (req, res) => {
  const c = await Commande.findById(req.params.id);
  c ? res.json(c) : res.status(404).json({ erreur: 'Commande introuvable' });
});
app.post('/commandes', async (req, res) => {
  const { clientId, produitId, quantite } = req.body || {};
  if (!mongoose.isValidObjectId(clientId) || !mongoose.isValidObjectId(produitId) || !Number.isInteger(quantite) || quantite < 1)
    throw erreur(400, 'clientId, produitId ou quantite invalide');
  await appelProtege('client-service', `/clients/${clientId}`, {}, cfg.retries);
  await appelProtege('produit-service', `/produits/${produitId}`, {}, cfg.retries); // lecture : retry sans risque
  const p = await appelProtege('produit-service', `/produits/${produitId}/reserver`, { // écriture : pas de retry
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quantite })
  });
  res.status(201).json(await Commande.create({ clientId, produitId, quantite, total: p.prix * quantite }));
});

app.get('/health', (req, res) => res.json({ status: 'UP' }));
app.use((err, req, res, next) => {
  const status = err.name === 'CastError' || err.name === 'ValidationError' ? 400 : err.status || 500;
  res.status(status).json({ erreur: err.message });
});
mongoose.connect(process.env.MONGO_URL).then(() =>
  app.listen(3000, () => { register(); setInterval(register, 10000); }));
