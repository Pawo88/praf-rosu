# Praf Roșu

Joc de strategie pentru telefon și browser, singur sau în echipă (până la 3 jucători).

- `public/`: jocul (o pagină HTML și imaginile)
- `server.js`: servește jocul și leagă jucătorii între ei. Node 18+, fără dependențe
- `render.yaml`: setările pentru Render

## Pornire pe calculator

    node server.js

Apoi deschide http://localhost:3000

## Publicare pe Render (gratuit)

1. Pune acest folder într-un depozit GitHub.
2. Pe render.com: New, Blueprint, alegi depozitul, Apply.
3. Primești o adresă de forma https://praf-rosu.onrender.com

## Cum merge coop-ul

Telefonul unuia dintre jucători (gazda) calculează lumea, iar serverul doar transmite mesajele.
Dacă gazda iese, serverul numește alt jucător. Camerele stau în memorie: dispar la repornirea
serverului, dar progresul fiecăruia e salvat în browserul lui.

Pentru că lumea e calculată pe telefoane, un jucător priceput ar putea trișa. E în regulă între
prieteni; pentru meciuri publice sau clasamente, lumea trebuie calculată pe server.
