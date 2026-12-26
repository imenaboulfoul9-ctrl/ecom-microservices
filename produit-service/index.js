const express = require('express');
const mongoose = require('mongoose');
const app = express();
app.use(express.json());
const cfg = require('./common')(app, 'produit-service');

const Produit = mongoose.model('Produit', new mongoose.Schema({
  nom: { type: String, required: true },
  prix: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0 }
}));
// Enregistrement dans Consul (répété : survit à un redémarrage de Consul)
const register = () => fetch('http://consul:8500/v1/agent/service/register', {
  method: 'PUT',
  body: JSON.stringify({ Name: 'produit-service', ID: 'produit-service', Address: 'produit-service', Port: 3000,
    Check: { HTTP: 'http://produit-service:3000/health', Interval: '5s' } })
}).catch(e => console.error('Consul indisponible:', e.message));

app.get('/produits', async (req, res) => res.json(await Produit.find()));
app.post('/produits', async (req, res) => res.status(201).json(await Produit.create(req.body)));
app.get('/produits/:id', async (req, res) => {
  const p = await Produit.findById(req.params.id);
  p ? res.json(p) : res.status(404).json({ erreur: 'Produit introuvable' });
});
// Décrément atomique du stock
app.post('/produits/:id/reserver', async (req, res) => {
  const q = req.body?.quantite;
  if (!Number.isInteger(q) || q < 1) return res.status(400).json({ erreur: 'Quantité invalide' });
  const p = await Produit.findOneAndUpdate(
    { _id: req.params.id, stock: { $gte: q } }, { $inc: { stock: -q } }, { new: true });
  p ? res.json(p) : res.status(409).json({ erreur: 'Stock insuffisant' });
});

app.get('/health', (req, res) => res.json({ status: 'UP' }));
app.use((err, req, res, next) => {
  const status = err.name === 'CastError' || err.name === 'ValidationError' ? 400 : err.status || 500;
  res.status(status).json({ erreur: err.message });
});
mongoose.connect(process.env.MONGO_URL).then(() =>
  app.listen(3000, () => { register(); setInterval(register, 10000); }));
