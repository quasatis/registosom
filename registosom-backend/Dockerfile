FROM node:22-bookworm
WORKDIR /app
RUN printf '%s\n' '#!/bin/sh' 'set -eu' 'cd /app' 'if [ ! -d node_modules/@strapi/strapi ]; then npm ci; fi' 'exec "$@"' > /entrypoint.sh \
  && chmod +x /entrypoint.sh
EXPOSE 1337
ENTRYPOINT ["/entrypoint.sh"]
CMD ["npm", "run", "develop"]
