# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity & Verification Gate**: Every read and write operation requires an authenticated user with `request.auth.token.email_verified == true`.
2. **PII Isolation (`users/{userId}`)**: A user profile contains PII (`email`). Only the owning user (`request.auth.uid == userId`) or a verified admin (`triswanto641@admin.sd.belajar.id` / `sdnnyiurmelambai@gmail.com` with `email_verified == true` or an entry in `/admins/{uid}`) may read the profile. Non-admin users cannot list other users' profiles or self-assign `role: 'admin'`.
3. **Immutable Ownership & Timestamps**: `createdAt` and `createdBy` (and `uid` on user profiles) are immutable after creation and must equal `request.time` and `request.auth.uid` respectively on `create`. All `updatedAt` fields must equal `request.time`.
4. **Shared School Scope & Strict Schema**: All shared school documents (`school_settings`, `homeroom_teachers`, `students`, `attendance`, `holidays`) must carry `schoolId == 'sd_utama'`, `updatedBy == request.auth.uid`, valid enum values (`className` in the 11 allowed classes, `status` in `['H', 'S', 'I', 'A']`, `semester` in `['Ganjil', 'Genap']`), and strict string length bounds.
5. **Relational Integrity on Attendance**: An `attendance` record cannot be created or updated unless the referenced `studentId` exists in `/students/{studentId}` (`exists()`), preventing orphaned attendance records.
6. **Path ID Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
7. **Admin-Only Menu & App Config Governance (`app_config`, `custom_menus`)**: Only verified Admins (`isAdmin()`) may create, update, or delete `/app_config/main` and `/custom_menus/{menuId}`. Custom menu external URLs must strictly match `https://` (`^https://[^\s]{1,292}$`) or be empty (`''`) to prevent `javascript:` URI injection.
8. **Admin-Only Announcements (`announcements`)**: All signed-in users may read `/announcements/{announcementId}`, while `create`, `update`, and `delete` are strictly limited to verified Admins (`isAdmin()`).
9. **Shared Student Case Book (`student_cases`)**: Authenticated, verified school users may read, create, update, and delete `/student_cases/{caseId}` scoped to `schoolId == 'sd_utama'`, with strict validation on `caseNumber` (1-40 chars), `studentName` (1-120 chars), `className` (empty or one of the 11 classes), `caseNote` (1-2000 chars), `caseDate` (`YYYY-MM-DD`), `dutyTeacher` (1-120 chars), and immutable `createdBy`/`createdAt`.
10. **Model 8355 Student Register (`model_8355`)**: Authenticated, verified school users may read and maintain `/model_8355/{studentId}` scoped to `schoolId == 'sd_utama'` and tied relationally to an existing `/students/{studentId}` document (`exists()`), enforcing strict `gender` (`'' | 'L' | 'P'`), `birthDate` (`''` or `YYYY-MM-DD`), `nik` (max 25 chars), `fatherName` (max 120 chars), `motherName` (max 120 chars), `address` (max 250 chars), and server timestamps.
11. **NilaiKu Assessment Matrix (`nilaiku_configs`, `nilaiku_grades`)**: Verified school users may maintain `/nilaiku_configs/{configId}` (bounded 1–12 Formative/Summative Lingkup Materi units and 1–15 TP columns per unit, valid calculation modes and weights) and `/nilaiku_grades/{gradeId}` scoped to `schoolId == 'sd_utama'` and relationally linked to an existing `/students/{studentId}` document (`exists()`), with strict 0–100 numeric bounds, bounded score arrays, immutable identity/scope keys, and server timestamps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/students` or writing `/attendance` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `request.auth.token.email == 'triswanto641@admin.sd.belajar.id'` with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Escalation**: Non-admin user creating `/users/{uid}` with `role: 'admin'` -> `PERMISSION_DENIED`.
4. **Role Escalation Update**: Existing user updating `/users/{uid}` to change `role` from `'user'` to `'admin'` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Non-admin user reading `/users/otherUid` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Creating `/students/stu_1` with an extra ghost field `isVerified: true` -> `PERMISSION_DENIED` (`hasOnly` rejects).
7. **Timestamp Forgery**: Creating `/students/stu_1` with `createdAt` set to a client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **Creator Spoofing**: Creating `/students/stu_1` with `createdBy: 'other_uid'` -> `PERMISSION_DENIED`.
9. **Invalid Class Enum**: Creating `/students/stu_1` with `className: 'Kelas 7 A'` -> `PERMISSION_DENIED`.
10. **Invalid Attendance Status**: Writing `/attendance/att_1` with `status: 'X'` -> `PERMISSION_DENIED`.
11. **Orphaned Attendance Record**: Writing `/attendance/att_1` referencing a non-existent `studentId: 'missing_stu'` -> `PERMISSION_DENIED`.
12. **Resource Poisoning (Oversized ID / String)**: Writing `/students/<1500_char_id>` or `name` exceeding 120 chars -> `PERMISSION_DENIED`.
