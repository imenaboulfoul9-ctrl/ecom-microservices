#!/bin/bash
set -e
U=http://localhost:8080
J='Content-Type: application/json'
for i in $(seq 30); do
  TOKEN=$(curl -sf $U/login -H "$J" -d '{"username":"admin","password":"admin"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
  [ -n "$TOKEN" ] && break
  sleep 2
done
A="Authorization: Bearer $TOKEN"
for i in $(seq 30); do curl -sf $U/produits -H "$A" && curl -sf $U/commandes -H "$A" && curl -sf $U/clients -H "$A" && curl -sf $U/paiements -H "$A" && break; sleep 2; done
echo
CID=$(curl -sf $U/clients -H "$A" -H "$J" -d '{"nom":"Sami","email":"sami@test.tn"}' | sed 's/.*"_id":"\([^"]*\)".*/\1/')
ID=$(curl -sf $U/produits -H "$A" -H "$J" -d '{"nom":"Clavier","prix":50,"stock":10}' | sed 's/.*"_id":"\([^"]*\)".*/\1/')
OID=$(curl -sf $U/commandes -H "$A" -H "$J" -d "{\"clientId\":\"$CID\",\"produitId\":\"$ID\",\"quantite\":2}" | sed 's/.*"_id":"\([^"]*\)".*/\1/')
for i in $(seq 30); do curl -sf $U/paiements -H "$A" -H "$J" -d "{\"commandeId\":\"$OID\",\"methode\":\"carte\"}" && break; sleep 2; done
sleep 3
echo
curl -sf $U/commandes -H "$A" | grep PAYEE
echo; echo OK
