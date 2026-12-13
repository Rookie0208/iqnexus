# Backend Dockerfile
FROM node:18-alpine

WORKDIR /app

# Native deps for bcrypt (needed when GitHub prebuilt binary download fails)
RUN apk add --no-cache python3 make g++

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy application files
COPY . .

# Expose port
EXPOSE 5001

# Start the application
CMD ["npm", "start"]
