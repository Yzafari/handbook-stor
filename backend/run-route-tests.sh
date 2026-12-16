#!/bin/bash
cd "$(dirname "$0")"
PORT=3000 node --experimental-test-module-mocks --test --test-timeout=15000 tests/web-phone-route.test.js > /tmp/route2.out 2>&1
