const express = require('express');
const mongoose = require('mongoose');
const app = express();
app.use(express.json());
const cfg = require('./common')(app, 'client-service');

const Client = mongoose.model('Client', new mongoose.Schema({
  nom: { type: String, required: true },
  email: { type: String, required: true }
}));
// Enregistrement dans Consul (répété : survit à un redémarrage de Consul)
const register = () => fetch('http://consul:8500/v1/agent/service/register', {
  method: 'PUT',
  body: JSON.stringify({ Name: 'client-service', ID: 'client-service', Address: 'client-service', Port: 3000,
    Check: { HTTP: 'http://client-service:3000/health', Interval: '5s' } })
}).catch(e => console.error('Consul indisponible:', e.message));

app.get('/clients', async (req, res) => res.json(await Client.find()));
app.post('/clients', async (req, res) => res.status(201).json(await Client.create(req.body)));
app.get('/clients/:id', async (req, res) => {
  const c = await Client.findById(req.params.id);
  c ? res.json(c) : res.status(404).json({ erreur: 'Client introuvable' });
});

app.get('/health', (req, res) => res.json({ status: 'UP' }));
app.use((err, req, res, next) => {
  const status = err.name === 'CastError' || err.name === 'ValidationError' ? 400 : err.status || 500;
  res.status(status).json({ erreur: err.message });
});
mongoose.connect(process.env.MONGO_URL).then(() =>
  app.listen(3000, () => { register(); setInterval(register, 10000); }));
