#!/bin/bash
# static check: syntax of the SIP client and presence of the new guards
node --check src/brekekejs/webrtcclient.js && grep -c "registration failed during a call, keep the call" src/brekekejs/webrtcclient.js && grep -c "authDiffers" src/utils/deeplink.ts
