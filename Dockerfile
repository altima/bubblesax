# Schlankes, unprivilegiertes Image: liefert die statischen Dateien über den
# mitgelieferten Node-Dev-Server aus. Läuft als Nicht-Root-Benutzer auf einem
# unprivilegierten Port (8000 > 1024), benötigt also keine besonderen Rechte.
FROM node:20-alpine

# Nicht-Root-Benutzer "node" ist im offiziellen Image bereits vorhanden (UID 1000).
WORKDIR /app

# Nur die wirklich benötigten Dateien kopieren, direkt dem node-Benutzer gehörend.
COPY --chown=node:node index.html server.js wwsimages.js package.json ./
COPY --chown=node:node css ./css
COPY --chown=node:node js ./js

USER node

ENV HOST=0.0.0.0 \
    PORT=8000
EXPOSE 8000

# Keine root-Rechte, keine zusätzlichen Capabilities nötig.
CMD ["node", "server.js"]
