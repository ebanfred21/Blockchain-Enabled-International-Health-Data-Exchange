import { describe, it, expect, beforeEach } from "vitest";
import { ClarityValue, cvToValue, stringUtf8CV, uintCV, buffCV, tupleCV, intCV, listCV, booleanCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HASH = 101;
const ERR_INVALID_METADATA = 102;
const ERR_INVALID_DISEASE_TYPE = 103;
const ERR_INVALID_REGION = 104;
const ERR_INVALID_CASE_COUNT = 106;
const ERR_DATA_ALREADY_EXISTS = 107;
const ERR_DATA_NOT_FOUND = 108;
const ERR_INVALID_ENCRYPTION_KEY = 109;
const ERR_COMPLIANCE_FAILED = 110;
const ERR_USER_NOT_REGISTERED = 111;
const ERR_INVALID_AGGREGATION_LEVEL = 112;
const ERR_INVALID_SYMPTOM_LIST = 113;
const ERR_INVALID_LOCATION_COORDS = 117;
const ERR_INVALID_SEVERITY = 118;
const ERR_MAX_SUBMISSIONS_EXCEEDED = 115;
const ERR_AUDIT_LOG_FAILED = 119;

type LocationCoords = { lat: number; lon: number };

interface Submission {
  dataHash: Uint8Array;
  metadata: string;
  diseaseType: string;
  region: string;
  timestamp: number;
  submitter: string;
  caseCount: number;
  encryptionKey: Uint8Array;
  aggregationLevel: string;
  symptomList: string[];
  status: boolean;
  locationCoords: LocationCoords;
  severity: number;
}

interface SubmissionUpdate {
  updatedMetadata: string;
  updatedTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class DataSubmissionMock {
  state: {
    nextSubmissionId: number;
    maxSubmissions: number;
    submissionFee: number;
    submissions: Map<number, Submission>;
    submissionUpdates: Map<number, SubmissionUpdate>;
    submissionsByHash: Map<string, number>;
  } = {
    nextSubmissionId: 0,
    maxSubmissions: 100000,
    submissionFee: 500,
    submissions: new Map(),
    submissionUpdates: new Map(),
    submissionsByHash: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  registeredUsers: Set<string> = new Set(["ST1TEST"]);
  complianceVerified: boolean = true;
  auditLogs: Array<{ id: number; action: string; sender: string; height: number }> = [];
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextSubmissionId: 0,
      maxSubmissions: 100000,
      submissionFee: 500,
      submissions: new Map(),
      submissionUpdates: new Map(),
      submissionsByHash: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.registeredUsers = new Set(["ST1TEST"]);
    this.complianceVerified = true;
    this.auditLogs = [];
    this.stxTransfers = [];
  }

  isUserRegistered(user: string): Result<boolean> {
    return { ok: true, value: this.registeredUsers.has(user) };
  }

  verifyCompliance(hash: Uint8Array, meta: string): Result<boolean> {
    return { ok: this.complianceVerified, value: this.complianceVerified };
  }

  logAudit(id: number, action: string): Result<boolean> {
    this.auditLogs.push({ id, action, sender: this.caller, height: this.blockHeight });
    return { ok: true, value: true };
  }

  submitData(
    dataHash: Uint8Array,
    metadata: string,
    diseaseType: string,
    region: string,
    caseCount: number,
    encryptionKey: Uint8Array,
    aggregationLevel: string,
    symptomList: string[],
    locationCoords: LocationCoords,
    severity: number
  ): Result<number> {
    if (this.state.nextSubmissionId >= this.state.maxSubmissions) return { ok: false, value: ERR_MAX_SUBMISSIONS_EXCEEDED };
    if (dataHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (!metadata || metadata.length > 256) return { ok: false, value: ERR_INVALID_METADATA };
    if (!["COVID-19", "Flu", "Ebola", "Other"].includes(diseaseType)) return { ok: false, value: ERR_INVALID_DISEASE_TYPE };
    if (!region || region.length > 100) return { ok: false, value: ERR_INVALID_REGION };
    if (caseCount <= 0) return { ok: false, value: ERR_INVALID_CASE_COUNT };
    if (encryptionKey.length !== 64) return { ok: false, value: ERR_INVALID_ENCRYPTION_KEY };
    if (!["Country", "Region", "City"].includes(aggregationLevel)) return { ok: false, value: ERR_INVALID_AGGREGATION_LEVEL };
    if (symptomList.length > 10) return { ok: false, value: ERR_INVALID_SYMPTOM_LIST };
    if (locationCoords.lat < -90 || locationCoords.lat > 90 || locationCoords.lon < -180 || locationCoords.lon > 180) return { ok: false, value: ERR_INVALID_LOCATION_COORDS };
    if (severity > 10) return { ok: false, value: ERR_INVALID_SEVERITY };
    if (!this.isUserRegistered(this.caller).value) return { ok: false, value: ERR_USER_NOT_REGISTERED };
    const hashKey = dataHash.toString();
    if (this.state.submissionsByHash.has(hashKey)) return { ok: false, value: ERR_DATA_ALREADY_EXISTS };
    if (!this.verifyCompliance(dataHash, metadata).ok) return { ok: false, value: ERR_COMPLIANCE_FAILED };

    this.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: "contract" });

    const id = this.state.nextSubmissionId;
    const submission: Submission = {
      dataHash,
      metadata,
      diseaseType,
      region,
      timestamp: this.blockHeight,
      submitter: this.caller,
      caseCount,
      encryptionKey,
      aggregationLevel,
      symptomList,
      status: true,
      locationCoords,
      severity,
    };
    this.state.submissions.set(id, submission);
    this.state.submissionsByHash.set(hashKey, id);
    this.logAudit(id, "submission-created");
    this.state.nextSubmissionId++;
    return { ok: true, value: id };
  }

  getSubmission(id: number): Submission | undefined {
    return this.state.submissions.get(id);
  }

  updateSubmission(id: number, updatedMetadata: string): Result<boolean> {
    const submission = this.state.submissions.get(id);
    if (!submission) return { ok: false, value: ERR_DATA_NOT_FOUND };
    if (submission.submitter !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!updatedMetadata || updatedMetadata.length > 256) return { ok: false, value: ERR_INVALID_METADATA };
    if (!this.verifyCompliance(submission.dataHash, updatedMetadata).ok) return { ok: false, value: ERR_COMPLIANCE_FAILED };

    const updated: Submission = {
      ...submission,
      metadata: updatedMetadata,
      timestamp: this.blockHeight,
    };
    this.state.submissions.set(id, updated);
    this.state.submissionUpdates.set(id, {
      updatedMetadata,
      updatedTimestamp: this.blockHeight,
      updater: this.caller,
    });
    this.logAudit(id, "submission-updated");
    return { ok: true, value: true };
  }

  getSubmissionCount(): Result<number> {
    return { ok: true, value: this.state.nextSubmissionId };
  }

  checkSubmissionExistence(hash: Uint8Array): Result<boolean> {
    return { ok: true, value: this.state.submissionsByHash.has(hash.toString()) };
  }
}

describe("DataSubmission", () => {
  let contract: DataSubmissionMock;

  beforeEach(() => {
    contract = new DataSubmissionMock();
    contract.reset();
  });

  it("submits data successfully", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const symptomList = ["Fever", "Cough"];
    const locationCoords = { lat: 40, lon: -74 };
    const result = contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      symptomList,
      locationCoords,
      5
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const submission = contract.getSubmission(0);
    expect(submission?.metadata).toBe("Sample meta");
    expect(submission?.diseaseType).toBe("COVID-19");
    expect(submission?.region).toBe("New York");
    expect(submission?.caseCount).toBe(100);
    expect(submission?.aggregationLevel).toBe("City");
    expect(submission?.symptomList).toEqual(symptomList);
    expect(submission?.locationCoords).toEqual(locationCoords);
    expect(submission?.severity).toBe(5);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "contract" }]);
    expect(contract.auditLogs).toHaveLength(1);
  });

  it("rejects duplicate data hash", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    const result = contract.submitData(
      dataHash,
      "Another meta",
      "Flu",
      "London",
      200,
      encryptionKey,
      "Region",
      ["Cough"],
      { lat: 51, lon: 0 },
      6
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_DATA_ALREADY_EXISTS);
  });

  it("rejects non-registered user", () => {
    contract.registeredUsers.clear();
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const result = contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_USER_NOT_REGISTERED);
  });

  it("rejects failed compliance", () => {
    contract.complianceVerified = false;
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const result = contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_COMPLIANCE_FAILED);
  });

  it("rejects invalid hash length", () => {
    const dataHash = new Uint8Array(31).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const result = contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects invalid disease type", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const result = contract.submitData(
      dataHash,
      "Sample meta",
      "Unknown",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DISEASE_TYPE);
  });

  it("updates submission successfully", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash,
      "Old meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    const result = contract.updateSubmission(0, "New meta");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const submission = contract.getSubmission(0);
    expect(submission?.metadata).toBe("New meta");
    const update = contract.state.submissionUpdates.get(0);
    expect(update?.updatedMetadata).toBe("New meta");
    expect(update?.updater).toBe("ST1TEST");
    expect(contract.auditLogs).toHaveLength(2);
  });

  it("rejects update for non-existent submission", () => {
    const result = contract.updateSubmission(99, "New meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_DATA_NOT_FOUND);
  });

  it("rejects update by non-submitter", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateSubmission(0, "New meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("returns correct submission count", () => {
    const dataHash1 = new Uint8Array(32).fill(1);
    const dataHash2 = new Uint8Array(32).fill(2);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash1,
      "Meta1",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    contract.submitData(
      dataHash2,
      "Meta2",
      "Flu",
      "London",
      200,
      encryptionKey,
      "Region",
      ["Cough"],
      { lat: 51, lon: 0 },
      6
    );
    const result = contract.getSubmissionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks submission existence correctly", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash,
      "Sample meta",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    const result = contract.checkSubmissionExistence(dataHash);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const fakeHash = new Uint8Array(32).fill(3);
    const result2 = contract.checkSubmissionExistence(fakeHash);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("rejects submission with empty metadata", () => {
    const dataHash = new Uint8Array(32).fill(1);
    const encryptionKey = new Uint8Array(64).fill(2);
    const result = contract.submitData(
      dataHash,
      "",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("rejects submission with max submissions exceeded", () => {
    contract.state.maxSubmissions = 1;
    const dataHash1 = new Uint8Array(32).fill(1);
    const dataHash2 = new Uint8Array(32).fill(2);
    const encryptionKey = new Uint8Array(64).fill(2);
    contract.submitData(
      dataHash1,
      "Meta1",
      "COVID-19",
      "New York",
      100,
      encryptionKey,
      "City",
      ["Fever"],
      { lat: 40, lon: -74 },
      5
    );
    const result = contract.submitData(
      dataHash2,
      "Meta2",
      "Flu",
      "London",
      200,
      encryptionKey,
      "Region",
      ["Cough"],
      { lat: 51, lon: 0 },
      6
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_SUBMISSIONS_EXCEEDED);
  });
});