FROM node:20-alpine
WORKDIR /app
COPY papas_place_league.zip ./
RUN unzip -q papas_place_league.zip && cp -r papas_place_league/. . && rm -rf papas_place_league papas_place_league.zip
RUN npm install --omit=dev
EXPOSE 3000
CMD ["npm", "start"]
