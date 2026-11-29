FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production TZ=Asia/Kolkata
# No npm dependencies: the server uses only Node's built-in modules.
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
