FROM node:24-alpine
WORKDIR /srv/nalssi
COPY server.js ./
COPY app/index.html app/manifest.webmanifest app/sw.js app/icon-192.png app/icon-512.png app/apple-touch-icon.png ./app/
ENV PORT=3000 NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "server.js"]
