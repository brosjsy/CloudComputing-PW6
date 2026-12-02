// Assemble evidence/pw78/experiment.json from the files the experiment wrote.
const fs = require('fs');

const evidence = process.argv[2];
const read = (name) => JSON.parse(fs.readFileSync(`${evidence}/${name}`, 'utf8'));
const text = (name) => fs.readFileSync(`${evidence}/${name}`, 'utf8');

const snapshot = read('snapshot.meta.json');
const createdBefore = read('created-before.json');
const createdAfter = read('created-after.json');
const createdNew = read('created-recovered.json');
const afterFailure = read('api-after-failure.json');
const afterRestore = read('api-after-restore.json');
const readback = read('readback.json');

const failureStart = (text('failure-output.txt').match(/^FAILURE_START=(.+)$/m) || [])[1];
const recoveryVerified = process.env.RECOVERY_VERIFIED;
const backupFile = (text('backup-output.txt').match(/^BACKUP_FILE=(.+)$/m) || [])[1];
const emptyVolume = (text('failure-output.txt').match(/^EMPTY_VOLUME=(.+)$/m) || [])[1];
const restoredVolume = (text('restore-output.txt').match(/^RESTORED_VOLUME=(.+)$/m) || [])[1];

const recoveryTimeSeconds = (Date.parse(recoveryVerified) - Date.parse(failureStart)) / 1000;
const dataLossWindowSeconds = (Date.parse(failureStart) - Date.parse(snapshot.snapshotTimestamp)) / 1000;
const rtoTargetSeconds = 5 * 60;
const rpoTargetSeconds = 15 * 60;

const lost = createdAfter.map((entry) => ({
  id: entry.response.id,
  service: entry.response.service,
  customer: entry.response.customer,
  slot: entry.response.slot,
  createdAt: entry.response.createdAt,
}));
const restoredNames = new Set(afterRestore.B.bookings.body.map((record) => record.service));
const recordsLost = lost.filter((record) => !restoredNames.has(record.service)).length;

const experiment = {
  snapshotTimestamp: snapshot.snapshotTimestamp,
  failureStart,
  recoveryVerifiedAt: recoveryVerified,
  recoveryTimeSeconds: Number(recoveryTimeSeconds.toFixed(3)),
  dataLossWindowSeconds: Number(dataLossWindowSeconds.toFixed(3)),
  recordsLost,
  lostRecords: lost,
  recordsInSnapshot: snapshot.records.map((record) => ({
    id: record.id,
    service: record.service,
    customer: record.customer,
    slot: record.slot,
    createdAt: record.createdAt,
  })),
  recordsAfterFailure: afterFailure.B.bookings.body,
  recordsAfterRestore: afterRestore.B.bookings.body.map((record) => ({
    id: record.id,
    service: record.service,
    customer: record.customer,
    slot: record.slot,
    createdAt: record.createdAt,
    status: record.status,
  })),
  newRecord: {
    createStatus: createdNew[0].status,
    readStatus: readback.status,
    record: readback.response,
  },
  backupFile,
  emptyVolume,
  restoredVolume,
  oldVolumeRemoved: process.env.OLD_VOLUME_REMOVED || null,
  rtoTargetSeconds,
  rpoTargetSeconds,
  rtoTarget: '5 minutes',
  rpoTarget: '15 minutes',
  rtoMet: recoveryTimeSeconds <= rtoTargetSeconds,
  rpoMet: dataLossWindowSeconds <= rpoTargetSeconds,
  createdBefore,
  createdAfter,
};

fs.writeFileSync(`${evidence}/experiment.json`, JSON.stringify(experiment, null, 2));
console.log(`RECOVERY_TIME_SECONDS=${experiment.recoveryTimeSeconds}`);
console.log(`DATA_LOSS_WINDOW_SECONDS=${experiment.dataLossWindowSeconds}`);
console.log(`RECORDS_LOST=${experiment.recordsLost}`);
console.log(`RTO_MET=${experiment.rtoMet}`);
console.log(`RPO_MET=${experiment.rpoMet}`);
console.log(`EXPERIMENT_JSON=${evidence}/experiment.json`);
