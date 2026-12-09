const config = require("config");
const TOLLERANCE_IN_MILLIS = config.get("RUN_TOLLERANCE_IN_MILLIS");
const TTL_TIME_TO_ADD_IN_MILLIS = config.get("TTL_TIME_TO_ADD_IN_MILLIS");

function isTimeToLeave (context){
    return context.getRemainingTimeInMillis() < TOLLERANCE_IN_MILLIS;
}

function isRecordToSend(record) {
    if (record.eventName != "INSERT")
        return false;

    if (record.dynamodb.NewImage.notToHandle &&
        (record.dynamodb.NewImage.notToHandle.BOOL == true || record.dynamodb.NewImage.notToHandle.S == "true")
       )
        return false;

    // il record è buono e va processato e inviato
    return true;
}

function isFutureAction(notBefore) {
    var date = new Date();
    let isoDateNow = date.toISOString();
    const isFuture = isoDateNow < notBefore;
    console.trace(
        "Evaluated action schedule; notBefore=%s, now=%s, isFuture=%s",
        notBefore,
        isoDateNow,
        isFuture
    );
    return isFuture;
}

function addDaysToDate(startDate, daysToAdd) {
    var date = new Date(startDate)
    let millisecond = date.getTime();

    let datePlusDays =  new Date(millisecond + TTL_TIME_TO_ADD_IN_MILLIS * daysToAdd)
    const unixTimestamp = Math.floor(datePlusDays.getTime() / 1000);

    return unixTimestamp;
}

module.exports = { isRecordToSend, isTimeToLeave, isFutureAction, addDaysToDate };
