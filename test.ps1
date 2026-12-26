$u = "http://localhost:8080"
function Envoyer($route, $corps) {
  Invoke-RestMethod "$u/$route" -Method Post -Headers $h -ContentType "application/json" -Body ($corps | ConvertTo-Json)
}
$h = @{}
$h = @{ Authorization = "Bearer $((Envoyer 'login' @{ username='admin'; password='admin' }).token)" }
$client = Envoyer 'clients' @{ nom='Sami'; email='sami@test.tn' }
$produit = Envoyer 'produits' @{ nom='Clavier'; prix=50; stock=10 }
$commande = Envoyer 'commandes' @{ clientId=$client._id; produitId=$produit._id; quantite=2 }
$commande
Envoyer 'paiements' @{ commandeId=$commande._id; methode='carte' }
