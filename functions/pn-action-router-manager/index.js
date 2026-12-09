const { handleEvent } = require("./src/app/eventHandler.js");

async function handler(event, context) {
  return await handleEvent(event, context);
}

exports.handler = handler;