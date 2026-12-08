# Use an official Node.js image based on Debian Linux.
# Includes the Node.js runtime and npm.
FROM node:22-bookworm-slim

# Set the working directory inside the container.
WORKDIR /app

# Copy project metadata.
COPY --chown=node:node package.json ./

# Copy only the files needed to run the application.
COPY --chown=node:node src/ ./src/
COPY --chown=node:node public/ ./public/

# Default application configuration.
ENV NODE_ENV=production
ENV PORT=3000

# Document the port used by the application.
EXPOSE 3000

# Run as a non-root user for better security.
USER node

# Start Node.js directly when the container starts.
CMD ["node", "src/server.js"]