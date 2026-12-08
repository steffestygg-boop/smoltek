# Smoltek · Mina Aktier

Smolteks investeraröversikt på [GitHub Pages](https://steffestygg-boop.github.io/smoltek/).

- Förhandsvisa lokalt med `python -m http.server` och öppna `http://localhost:8000`.
- Kör `python scripts/render_layout.py` efter förändringar av avsnittens rubriker, ordning eller bolagsprofil.
- GitHub Actions uppdaterar nyheter och marknadsdata kl. 09.00 svensk tid. Kursen kontrolleras även under börsdagen. Sidan visar källtid för senaste tillgängliga kurs.
- Marknadsdata och nyhetsrubriker hämtas automatiskt. Uppdatera finansiering, aktieantal, värderingar och milstolpar efter granskning av respektive bolagsbesked. Lägg då till originalkällan i `data/news_review.json`.
