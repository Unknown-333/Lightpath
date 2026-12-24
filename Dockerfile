# Runs the published Lightpath MCP server over stdio, for MCP directories such as Glama.
# It answers initialize and tools/list with no Chrome and no app running.
# To trace a real app, run Lightpath next to your app instead: npx @lightpath-dev/cli init
FROM node:22-slim

ARG LIGHTPATH_VERSION=0.1.6
RUN npm install --global --omit=dev "@lightpath-dev/cli@${LIGHTPATH_VERSION}" \
  && npm cache clean --force \
  && mkdir /workspace && chown node:node /workspace

WORKDIR /workspace
USER node

ENTRYPOINT ["lightpath", "mcp"]
