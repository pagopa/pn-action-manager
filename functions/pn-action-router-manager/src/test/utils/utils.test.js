//2024-07-05T13:15:11.508Z
const { expect } = require("chai");
const config = require("config");
const {
  addDaysToDate,
  isFutureAction,
  isRecordToSend,
  isTimeToLeave
} = require("../../app/utils/utils.js");

describe("isRecordToSend", function () {
  it("accepts INSERT records that are not marked as notToHandle", function () {
    expect(isRecordToSend({
      eventName: "INSERT",
      dynamodb: { NewImage: {} }
    })).to.equal(true);
    expect(isRecordToSend({
      eventName: "INSERT",
      dynamodb: { NewImage: { notToHandle: { BOOL: false } } }
    })).to.equal(true);
    expect(isRecordToSend({
      eventName: "INSERT",
      dynamodb: { NewImage: { notToHandle: { S: "false" } } }
    })).to.equal(true);
  });

  it("rejects non-INSERT records", function () {
    expect(isRecordToSend({ eventName: "MODIFY" })).to.equal(false);
    expect(isRecordToSend({ eventName: "REMOVE" })).to.equal(false);
  });

  it("rejects INSERT records marked notToHandle as BOOL or string", function () {
    expect(isRecordToSend({
      eventName: "INSERT",
      dynamodb: { NewImage: { notToHandle: { BOOL: true } } }
    })).to.equal(false);
    expect(isRecordToSend({
      eventName: "INSERT",
      dynamodb: { NewImage: { notToHandle: { S: "true" } } }
    })).to.equal(false);
  });
});

describe("isTimeToLeave", function () {
  const tolerance = config.get("RUN_TOLLERANCE_IN_MILLIS");

  it("returns true only when remaining time is below the configured tolerance", function () {
    expect(isTimeToLeave({ getRemainingTimeInMillis: () => tolerance - 1 })).to.equal(true);
    expect(isTimeToLeave({ getRemainingTimeInMillis: () => tolerance })).to.equal(false);
    expect(isTimeToLeave({ getRemainingTimeInMillis: () => tolerance + 1 })).to.equal(false);
  });
});

describe("isFutureAction", function () {
  it("returns true for a future notBefore timestamp", function () {
    expect(isFutureAction(new Date(Date.now() + 60_000).toISOString())).to.equal(true);
  });

  it("returns false for a past notBefore timestamp", function () {
    expect(isFutureAction(new Date(Date.now() - 60_000).toISOString())).to.equal(false);
  });
});

describe("addDateTest", function () {
  it("test Ok", async () => {
    let startDate = "2024-07-25T13:15:11.508011744Z";
    

    let endDate = addDaysToDate(startDate, 10);

    console.log("EndDate is ",endDate);

    expect(endDate).deep.equals(1722777311);
  });
});