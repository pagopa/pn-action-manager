const { isRecordToSend, isFutureAction } = require("./utils/utils.js");
const { getActionDestination } = require("./utils/getActionDestination.js");
const { writeMessagesToEventBridge } = require("./eventBridge/writeToEventBridge.js");
const { writeMessagesToDynamo } = require("./dynamo/writeToDynamo.js");
const { unmarshall } = require("@aws-sdk/util-dynamodb");
const { ActionUtils } = require("pn-action-common");
const config = require("config");

async function handleEvent(event, context) {
  let notSendedActions = await startHandleEvent(event, context);
  const result = {
    batchItemFailures: [],
  };
  if (notSendedActions.length !== 0) {
    notSendedActions.forEach((element) =>
      result.batchItemFailures.push({ itemIdentifier: element.kinesisSeqNo })
    );
  }
  console.info(
    "Invocation completed; records=%d, failedRecords=%d",
    event.Records.length,
    result.batchItemFailures.length
  );
  return result;
}

async function startHandleEvent(event, context) {
  for (var i = 0; i < event.Records.length; i++) {
    let record = event.Records[i];
    let sequenceNumber = record.kinesis.sequenceNumber;
    let decodedRecord = decodeBase64(record.kinesis.data);

    if (isRecordToSend(decodedRecord)) {
      const action = mapMessageFromKinesisToAction(decodedRecord, sequenceNumber);
      let unsent = [];
      if (isFutureAction(action.notBefore)) {
        console.debug("Future action=%s", action.actionId);
        unsent = await writeMessagesToDynamo([action], context);
      } else {
        console.debug("Immediate action=%s", action.actionId);
        unsent = await writeMessagesToEventBridge([action], context);
      }

      if (unsent.length != 0) {
        console.warn("Action NOT delivered=%s, sequenceNumber=%s",
          action.actionId,
          sequenceNumber
        );
        return unsent;
      }
    }
  }

  return [];
}

function mapMessageFromKinesisToAction(record, sequenceNumber) {
  let action = record.dynamodb.NewImage;
  const regularAction = unmarshall(action);
  regularAction.kinesisSeqNo = sequenceNumber;
  return regularAction;
}

function decodeBase64(encodedRecord) {
  var decodedString = Buffer.from(encodedRecord, "base64").toString();
  return JSON.parse(decodedString);
}

module.exports = { handleEvent };
