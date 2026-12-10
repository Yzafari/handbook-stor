# OpenSearch for hosts that build from this repository (e.g. a sakoocloud Docker app).
#
# TLS is terminated by the platform edge, so the public URL is https:// while the
# REST listener inside the container stays plain HTTP - backend/src/config/env.js
# only requires the client-side URL to be HTTPS. The security plugin stays on:
# every request needs Basic auth and no document text leaves without it.
#
# Set at runtime: discovery.type=single-node, plugins.security.ssl.http.enabled=false,
# OPENSEARCH_INITIAL_ADMIN_PASSWORD=<strong password>, OPENSEARCH_JAVA_OPTS=-Xms1g -Xmx1g
FROM opensearchproject/opensearch:2.19.1
