# ETHIOPIA-SMART-NATIONS-X
Official digital innovation platform for Ethiopia, Africa and the world.


### Student conduct review (migration 006)

Apply migrations in order through `006_student_conduct_review.sql`. Existing conduct rows remain approved. New teacher-submitted conduct entries are saved as `pending`; an authorized UEMS administrator reviews them through the Conduct Records panel and approves or rejects each entry. Parent dashboard and report-card responses include approved records only. A pending concern prevents the system from generating an automatic "no concern recorded" positive status. Review actions are written to the audit log.

Review endpoint: `PATCH /api/uems/conduct/:id/review` with `{"decision":"approved" | "rejected","note":"optional review note"}`. The endpoint is restricted to UEMS administrators.
