(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HASH u101)
(define-constant ERR-INVALID-METADATA u102)
(define-constant ERR-INVALID-DISEASE-TYPE u103)
(define-constant ERR-INVALID-REGION u104)
(define-constant ERR-INVALID-TIMESTAMP u105)
(define-constant ERR-INVALID-CASE-COUNT u106)
(define-constant ERR-DATA-ALREADY-EXISTS u107)
(define-constant ERR-DATA-NOT-FOUND u108)
(define-constant ERR-INVALID-ENCRYPTION-KEY u109)
(define-constant ERR-COMPLIANCE-FAILED u110)
(define-constant ERR-USER-NOT-REGISTERED u111)
(define-constant ERR-INVALID-AGGREGATION-LEVEL u112)
(define-constant ERR-INVALID-SYMPTOM-LIST u113)
(define-constant ERR-INVALID-STATUS u114)
(define-constant ERR-MAX-SUBMISSIONS-EXCEEDED u115)
(define-constant ERR-INVALID-CURRENCY u116)
(define-constant ERR-INVALID-LOCATION-COORDS u117)
(define-constant ERR-INVALID-SEVERITY u118)
(define-constant ERR-AUDIT-LOG-FAILED u119)
(define-constant ERR-INVALID-POINTER u120)

(define-data-var next-submission-id uint u0)
(define-data-var max-submissions uint u100000)
(define-data-var submission-fee uint u500)
(define-data-var user-registry-contract principal tx-sender)
(define-data-var compliance-verifier-contract principal tx-sender)
(define-data-var audit-logger-contract principal tx-sender)

(define-map submissions
  uint
  {
    data-hash: (buff 32),
    metadata: (string-utf8 256),
    disease-type: (string-utf8 50),
    region: (string-utf8 100),
    timestamp: uint,
    submitter: principal,
    case-count: uint,
    encryption-key: (buff 64),
    aggregation-level: (string-utf8 20),
    symptom-list: (list 10 (string-utf8 50)),
    status: bool,
    location-coords: (tuple (lat int) (lon int)),
    severity: uint
  }
)

(define-map submissions-by-hash
  (buff 32)
  uint)

(define-map submission-updates
  uint
  {
    updated-metadata: (string-utf8 256),
    updated-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-submission (id uint))
  (map-get? submissions id)
)

(define-read-only (get-submission-updates (id uint))
  (map-get? submission-updates id)
)

(define-read-only (is-submission-registered (hash (buff 32)))
  (is-some (map-get? submissions-by-hash hash))
)

(define-private (validate-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-metadata (meta (string-utf8 256)))
  (if (and (> (len meta) u0) (<= (len meta) u256))
      (ok true)
      (err ERR-INVALID-METADATA))
)

(define-private (validate-disease-type (dtype (string-utf8 50)))
  (if (or (is-eq dtype "COVID-19") (is-eq dtype "Flu") (is-eq dtype "Ebola") (is-eq dtype "Other"))
      (ok true)
      (err ERR-INVALID-DISEASE-TYPE))
)

(define-private (validate-region (reg (string-utf8 100)))
  (if (and (> (len reg) u0) (<= (len reg) u100))
      (ok true)
      (err ERR-INVALID-REGION))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-case-count (count uint))
  (if (> count u0)
      (ok true)
      (err ERR-INVALID-CASE-COUNT))
)

(define-private (validate-encryption-key (key (buff 64)))
  (if (is-eq (len key) u64)
      (ok true)
      (err ERR-INVALID-ENCRYPTION-KEY))
)

(define-private (validate-aggregation-level (level (string-utf8 20)))
  (if (or (is-eq level "Country") (is-eq level "Region") (is-eq level "City"))
      (ok true)
      (err ERR-INVALID-AGGREGATION-LEVEL))
)

(define-private (validate-symptom-list (symptoms (list 10 (string-utf8 50))))
  (if (<= (len symptoms) u10)
      (ok true)
      (err ERR-INVALID-SYMPTOM-LIST))
)

(define-private (validate-location-coords (coords (tuple (lat int) (lon int))))
  (if (and (>= (get lat coords) -90) (<= (get lat coords) 90) (>= (get lon coords) -180) (<= (get lon coords) 180))
      (ok true)
      (err ERR-INVALID-LOCATION-COORDS))
)

(define-private (validate-severity (sev uint))
  (if (<= sev u10)
      (ok true)
      (err ERR-INVALID-SEVERITY))
)

(define-private (check-user-registered (user principal))
  (contract-call? .user-registry is-registered user)
)

(define-private (verify-compliance (data-hash (buff 32)) (meta (string-utf8 256)))
  (contract-call? .compliance-verifier verify data-hash meta)
)

(define-private (log-audit (id uint) (action (string-utf8 50)))
  (contract-call? .audit-logger log-event id action tx-sender block-height)
)

(define-public (submit-data
  (data-hash (buff 32))
  (metadata (string-utf8 256))
  (disease-type (string-utf8 50))
  (region (string-utf8 100))
  (case-count uint)
  (encryption-key (buff 64))
  (aggregation-level (string-utf8 20))
  (symptom-list (list 10 (string-utf8 50)))
  (location-coords (tuple (lat int) (lon int)))
  (severity uint)
)
  (let (
        (next-id (var-get next-submission-id))
        (current-max (var-get max-submissions))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-SUBMISSIONS-EXCEEDED))
    (try! (validate-hash data-hash))
    (try! (validate-metadata metadata))
    (try! (validate-disease-type disease-type))
    (try! (validate-region region))
    (try! (validate-case-count case-count))
    (try! (validate-encryption-key encryption-key))
    (try! (validate-aggregation-level aggregation-level))
    (try! (validate-symptom-list symptom-list))
    (try! (validate-location-coords location-coords))
    (try! (validate-severity severity))
    (asserts! (is-ok (check-user-registered tx-sender)) (err ERR-USER-NOT-REGISTERED))
    (asserts! (is-none (map-get? submissions-by-hash data-hash)) (err ERR-DATA-ALREADY-EXISTS))
    (asserts! (is-ok (verify-compliance data-hash metadata)) (err ERR-COMPLIANCE-FAILED))
    (try! (stx-transfer? (var-get submission-fee) tx-sender (as-contract tx-sender)))
    (map-set submissions next-id
      {
        data-hash: data-hash,
        metadata: metadata,
        disease-type: disease-type,
        region: region,
        timestamp: block-height,
        submitter: tx-sender,
        case-count: case-count,
        encryption-key: encryption-key,
        aggregation-level: aggregation-level,
        symptom-list: symptom-list,
        status: true,
        location-coords: location-coords,
        severity: severity
      }
    )
    (map-set submissions-by-hash data-hash next-id)
    (try! (log-audit next-id "submission-created"))
    (var-set next-submission-id (+ next-id u1))
    (print { event: "data-submitted", id: next-id })
    (ok next-id)
  )
)

(define-public (update-submission
  (submission-id uint)
  (updated-metadata (string-utf8 256))
)
  (let ((submission (map-get? submissions submission-id)))
    (match submission
      s
        (begin
          (asserts! (is-eq (get submitter s) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-metadata updated-metadata))
          (asserts! (is-ok (verify-compliance (get data-hash s) updated-metadata)) (err ERR-COMPLIANCE-FAILED))
          (map-set submissions submission-id
            (merge s
              {
                metadata: updated-metadata,
                timestamp: block-height
              }
            )
          )
          (map-set submission-updates submission-id
            {
              updated-metadata: updated-metadata,
              updated-timestamp: block-height,
              updater: tx-sender
            }
          )
          (try! (log-audit submission-id "submission-updated"))
          (print { event: "submission-updated", id: submission-id })
          (ok true)
        )
      (err ERR-DATA-NOT-FOUND)
    )
  )
)

(define-public (get-submission-count)
  (ok (var-get next-submission-id))
)

(define-public (check-submission-existence (hash (buff 32)))
  (ok (is-submission-registered hash))
)