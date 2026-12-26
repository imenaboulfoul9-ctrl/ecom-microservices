# Mini e-commerce en microservices

Client -> Gateway (8080, JWT) -> produit-service (MongoDB)
                              -> commande-service (MongoDB) --REST--> produit-service
Découverte : Consul (équivalent d'Eureka), http://localhost:8500

## Lancer
    docker compose up --build
    bash test.sh        # dans un 2e terminal (Git Bash sous Windows)

## API (via la gateway)
- POST /login {"username":"admin","password":"admin"}
- GET, POST /produits ; GET /produits/{id}
- GET, POST /commandes {"clientId":"...","produitId":"...","quantite":2}
Ajouter l'en-tête : Authorization: Bearer <token>

- GET, POST /clients {"nom":"...","email":"..."} ; GET /clients/{id}
- GET, POST /paiements {"commandeId":"...","methode":"carte"}

Test sous PowerShell : .\test.ps1

## Démo de la résilience
    docker compose stop produit-service
Passer une commande : réponse 503 ; après plusieurs échecs le circuit s'ouvre.
    docker compose start produit-service

## Limite connue
Si l'enregistrement de la commande échoue après la réservation, le stock n'est pas restauré
(solution : pattern Saga avec compensation).
