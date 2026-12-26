const express = require('express');
const mongoose = require('mongoose');
const CircuitBreaker = require('opossum');
const app = express();
app.use(express.json());
const cfg = require('./common')(app, 'paiement-service');

const Paiement = mongoose.model('Paiement', new mongoose.Schema({
  commandeId: { type: String, unique: true }, montant: Number, methode: String
}, { timestamps: true }));
// Enregistrement dans Consul (répété : survit à un redémarrage de Consul)
const register = () => fetch('http://consul:8500/v1/agent/service/register', {
  method: 'PUT',
  body: JSON.stringify({ Name: 'paiement-service', ID: 'paiement-service', Address: 'paiement-service', Port: 3000,
    Check: { HTTP: 'http://paiement-service:3000/health', Interval: '5s' } })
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

const bus = require('./events')();
app.get('/paiements', async (req, res) => res.json(await Paiement.find()));
app.post('/paiements', async (req, res) => {
  const { commandeId, methode } = req.body || {};
  if (!mongoose.isValidObjectId(commandeId) || !['carte', 'especes'].includes(methode))
    throw erreur(400, 'commandeId ou methode (carte, especes) invalide');
  if (!bus.pret()) throw erreur(503, 'Messagerie indisponible');
  const c = await appelProtege('commande-service', `/commandes/${commandeId}`, {}, cfg.retries);
  try {
    const paiement = await Paiement.create({ commandeId, methode, montant: c.total });
    bus.publier({ commandeId });
    res.status(201).json(paiement);
  } catch (e) {
    throw e.code === 11000 ? erreur(409, 'Commande déjà payée') : e;
  }
});

app.get('/health', (req, res) => res.json({ status: 'UP' }));
app.use((err, req, res, next) => {
  const status = err.name === 'CastError' || err.name === 'ValidationError' ? 400 : err.status || 500;
  res.status(status).json({ erreur: err.message });
});
mongoose.connect(process.env.MONGO_URL).then(() =>
  app.listen(3000, () => { register(); setInterval(register, 10000); }));
