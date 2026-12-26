// Messagerie RabbitMQ avec reconnexion automatique
const amqp = require('amqplib');
const QUEUE = 'paiement.effectue';
module.exports = handler => {
  let canal = null;
  async function connecter() {
    try {
      const cnx = await amqp.connect('amqp://rabbitmq');
      cnx.on('error', () => {});
      cnx.on('close', () => { canal = null; setTimeout(connecter, 3000); });
      const ch = await cnx.createChannel();
      await ch.assertQueue(QUEUE, { durable: true });
      if (handler) await ch.consume(QUEUE, async m => {
        if (!m) return;
        try { await handler(JSON.parse(m.content)); ch.ack(m); }
        catch (e) { console.error(e.message); ch.nack(m, false, false); }
      });
      canal = ch;
    } catch { setTimeout(connecter, 3000); }
  }
  connecter();
  return {
    pret: () => canal !== null,
    publier: msg => canal?.sendToQueue(QUEUE, Buffer.from(JSON.stringify(msg)), { persistent: true })
  };
};
