FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_API_BASE_URL=http://localhost:5000/api
ARG VITE_HLS_STREAM_URL=http://localhost:8888/traffic/index.m3u8
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_HLS_STREAM_URL=$VITE_HLS_STREAM_URL

COPY package*.json ./
RUN npm install && npm cache clean --force

COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD wget -q --spider http://127.0.0.1/ || exit 1
