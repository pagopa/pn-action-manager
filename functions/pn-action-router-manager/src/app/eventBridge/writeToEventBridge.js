const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const { EventBridgeClient, PutEventsCommand } = require("@aws-sdk/client-eventbridge");
const { NodeHttpHandler } = require("@aws-sdk/node-http-handler");
const { v4: uuidv4 } = require("uuid");
const config = require("config");
const { isTimeToLeave } = require("../utils/utils.js");
const { ActionUtils } = require("pn-action-common");

const MAX_EVENT_BRIDGE_BATCH = config.get("MAX_EVENT_BRIDGE_BATCH");
const DEFAULT_SOCKET_TIMEOUT = config.get("timeout.DEFAULT_SOCKET_TIMEOUT");
const DEFAULT_REQUEST_TIMEOUT = config.get("timeout.DEFAULT_REQUEST_TIMEOUT");
const DEFAULT_CONNECTION_TIMEOUT = config.get("timeout.DEFAULT_CONNECTION_TIMEOUT");
const TIMEOUT_EXCEPTIONS = config.get("TIMEOUT_EXCEPTIONS");
const BUS_NAME = config.get("BUS_NAME");

const sqs = new SQSClient({
    requestHandler: new NodeHttpHandler({
      connectionTimeout: DEFAULT_CONNECTION_TIMEOUT,
      requestTimeout: DEFAULT_REQUEST_TIMEOUT,
      socketTimeout: DEFAULT_SOCKET_TIMEOUT,
    }),
});
const eventBridgeclient = new EventBridgeClient({});

async function writeMessagesToEventBridge(immediateActions, context) {
  while (immediateActions.length > 0 && !isTimeToLeave(context)) {
    let splicedActionsArray = immediateActions.splice(0, MAX_EVENT_BRIDGE_BATCH);
    let actionsToSendMapped = getMappedMessageToSend(splicedActionsArray);

    const command = createBatchCommand(actionsToSendMapped);

    try {
      checkMandatoryInformation(actionsToSendMapped);
      const response = await eventBridgeclient.send(command);

      const failedEntryCount = response?.FailedEntryCount ?? response?.FailedEntityCount ?? 0;
      console.debug(
        "EventBridge batch completed; count=%d, failedEntries=%d",
        splicedActionsArray.length,
        failedEntryCount
      );

      if (failedEntryCount > 0) {
        const failedActions = splicedActionsArray.filter((_, index) => {
          const entry = response.Entries[index];
          return entry && entry.ErrorCode != null;
        });
        console.warn(
          "EventBridge returned failed entries; rescheduling count=%d, actionIds=%j",
          failedActions.length,
          failedActions.map((action) => action.actionId)
        );
        return [...failedActions];
      }
    }
    catch (exceptions) {
      if (exceptions.name && TIMEOUT_EXCEPTIONS.includes(exceptions.name)) {
        console.warn(
          "EventBridge request timed out (%s: %s); sending batch to timeout DLQ; actionIds=%j",
          exceptions.name,
          exceptions.message,
          splicedActionsArray.map((action) => action.actionId)
        );
        let actionTimeoutDlqUrl = config.get("ACTION_TIMEOUT_ERROR_DLQ_URL");
        await writeMessagesToSqsWithoutReturnFailed(actionsToSendMapped, actionTimeoutDlqUrl);

      }else{
        console.error(
          "EventBridge request failed; rescheduling batch; actionIds=%j",
          splicedActionsArray.map((action) => action.actionId),
          exceptions
        );
        return splicedActionsArray; //Non si conoscono gli item specifici falliti, viene restituito tutto il batch
      }
    }
  }

  if (immediateActions.length > 0) {
    console.warn("Invocation time budget reached before all actions were sent; remainingActions=%d",
      immediateActions.length
    );
  }
  return immediateActions;

};

function checkMandatoryInformation(actionsToSendMapped){

  if (!actionsToSendMapped || actionsToSendMapped.length === 0){
    throw new Error("message to send cannot be empty");
  }
}

function getMappedMessageToSend(splicedActionsArray){
  let actionsToSendMapped = [];
  splicedActionsArray.forEach(function (action) {
    let messageToSend = mapActionToEventBridgeMessage(action);
    actionsToSendMapped.push(messageToSend);
  });
  return actionsToSendMapped;
}

function mapActionToEventBridgeMessage(action) {
    let uuid = uuidv4();
    let copiedAction = Object.assign({}, action);
    delete copiedAction.kinesisSeqNo;
    delete copiedAction.ttl;

    if(copiedAction.details){
      copiedAction.details.actionType = action.type;
    }

    console.trace("copiedAction", JSON.stringify(copiedAction));

    const messageDetail = {
        body: copiedAction,
        routingActionType: ActionUtils.getCompleteActionType(action?.type, action?.details)
    }

    if(copiedAction.communicationType) {
      messageDetail.communicationType = copiedAction.communicationType;
    }

    const message = {
      Source: "pn-action-manager",
      DetailType: "ActionManagerEventOutcome",
      Detail: JSON.stringify(messageDetail)
    };
    return message;
}

function createBatchCommand(actionsToSendMapped){
  console.log("Sending batch message: %j", actionsToSendMapped);
  const command = new PutEventsCommand({
    Entries: actionsToSendMapped.map(msg => ({
      ...msg,
      EventBusName: BUS_NAME
    }))
  });
  return command;
}

async function writeMessagesToSqsWithoutReturnFailed(actionsToSendMapped, destinationQueueUrl) {
  const command = createBatchSqsCommand(actionsToSendMapped, destinationQueueUrl);

  try {
    checkMandatorySqsInformation(actionsToSendMapped, destinationQueueUrl);
    const response = await sqs.send(command);

    if (response.Failed && response.Failed.length > 0) {
      console.error("Failed to send messages to timeout DLQ; failures=%j",
        response.Failed.map(({ Id, Code, Message }) => ({ Id, Code, Message }))
      );
    } else {
      console.debug(
        "Sent actions to timeout DLQ; count=%d",
        actionsToSendMapped.length
      );
    }
  }
  catch (exceptions) {
    console.error(
      "Failed to send actions to timeout DLQ; count=%d",
      actionsToSendMapped.length,
      exceptions
    );
  }
}

function createBatchSqsCommand(actionsToSendMapped, destinationQueueUrl){
  const input = {
    Entries: actionsToSendMapped,
    QueueUrl: destinationQueueUrl,
  };
  return new SendMessageBatchCommand(input);
}

function checkMandatorySqsInformation(actionsToSendMapped, destinationQueueUrl){
  if (!destinationQueueUrl){
    throw new Error("No SQS queue supplied");
  }

  if (!actionsToSendMapped || actionsToSendMapped.length === 0){
    throw new Error("message to send cannot be empty");
  }
}

module.exports = { writeMessagesToEventBridge };