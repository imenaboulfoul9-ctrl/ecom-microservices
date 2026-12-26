# Mini e-commerce en microservices

Client -> Gateway (8080, JWT) -> client, produit, commande, paiement
- commande-service --REST--> client-service, produit-service
- paiement-service --REST--> commande-service
- paiement-service --RabbitMQ--> commande-service (statut PAYEE)

Une base MongoDB par service. Configuration : config/app.json -> Consul KV.

## Lancer
    docker compose up --build -d

| Outil | Adresse |
|---|---|
| Front-end (admin/admin) | http://localhost:8080 |
| Consul (découverte, config) | http://localhost:8500 |
| RabbitMQ (guest/guest) | http://localhost:15672 |
| Prometheus | http://localhost:9090 |
| Grafana (dashboard Ecom Microservices) | http://localhost:3001 |

Tests : test.ps1, test.sh ou la collection Postman.
