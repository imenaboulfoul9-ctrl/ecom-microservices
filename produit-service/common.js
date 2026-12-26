// Commun : configuration centralisée (Consul KV), logs et métriques Prometheus
const client = require('prom-client');
module.exports = (app, service) => {
  const cfg = { timeoutMs: 2000, retries: 3, jwtExpiration: '1h', logRequests: true };
  const charger = () => fetch('http://consul:8500/v1/kv/config/app?raw')
    .then(r => r.ok ? r.json() : {}).then(c => Object.assign(cfg, c)).catch(() => {});
  charger(); setInterval(charger, 10000);
  client.register.setDefaultLabels({ service });
  client.collectDefaultMetrics();
  const duree = new client.Histogram({ name: 'http_request_duration_seconds',
    help: 'Durée des requêtes HTTP', labelNames: ['method', 'route', 'status'] });
  app.use((req, res, next) => {
    const url = req.originalUrl;
    if (url === '/health' || url === '/metrics') return next();
    const seg = url.split(/[/?]/)[1];
    const route = ['login', 'clients', 'produits', 'commandes', 'paiements'].includes(seg) ? '/' + seg : 'autre';
    const fin = duree.startTimer({ method: req.method, route });
    res.on('finish', () => {
      fin({ status: res.statusCode });
      if (cfg.logRequests) console.log(`[${service}] ${req.method} ${url} ${res.statusCode}`);
    });
    next();
  });
  app.get('/metrics', async (req, res) => res.type(client.register.contentType).send(await client.register.metrics()));
  return cfg;
};
