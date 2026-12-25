#!/bin/sh
# The native core's own checks (no window, no world): ports/core/test/run.sh
set -e
cd "$(dirname "$0")/../../.."
mkdir -p ports/build/tests
c++ -std=c++17 -O1 -Wall -Wextra -o ports/build/tests/mixer ports/core/test/mixer_test.cpp ports/core/src/mixer.cpp
ports/build/tests/mixer
