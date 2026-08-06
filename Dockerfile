# Build stage
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# URL de la API de voces (repo bingo-api). Vite la inlinea en el bundle en
# tiempo de build, así que tiene que estar acá y no en runtime. Si queda
# vacía, la app no llama a ninguna API y oculta el formulario de envío de
# voces: es el modo en que funcionó mientras el backend no existía.
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build-only

# Production stage
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
RUN chown -R nginx:nginx /usr/share/nginx/html && chmod -R 755 /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
