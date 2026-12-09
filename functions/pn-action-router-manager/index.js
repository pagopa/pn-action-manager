const { handleEvent } = require("./src/app/eventHandler.js");

async function handler(event, context) {
  console.info("[ACTION_ROUTER] Invocation started; records=%s", event?.Records?.length);
  return await handleEvent(event, context);
}

exports.handler = handler;