-- Which bills have been sent to Zoho Books. One row per bill, so a retry can never post it twice.
-- NEVER edit this file after it has been applied. Add a new numbered file instead.
CREATE TABLE IF NOT EXISTS wms_zoho_postings (
  weighment_id BIGINT UNSIGNED NOT NULL,
  bill_no      VARCHAR(40)  NOT NULL,
  kind         VARCHAR(10)  NOT NULL,           -- bill / invoice
  status       ENUM('posting','posted','failed') NOT NULL,
  zoho_id      VARCHAR(64)  NULL,
  message      VARCHAR(500) NULL,
  posted_by    VARCHAR(60)  NOT NULL DEFAULT '',
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (weighment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
