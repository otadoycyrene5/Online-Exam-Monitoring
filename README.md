# E-Watch

A Google Forms-Based Online Examination System with Real-Time Student Behavior Monitoring

## 1. Project Overview

E-Watch helps teachers run Google Forms examinations and review browser activity with student consent. Teachers create and manage examinations on the Teacher Website. Students use the Chrome extension to find assigned examinations, open the linked form, and report completion. Both apps use the same local backend.

## 2. System Features

### Teacher Website

- Register and sign in, manage classes, and enroll registered students.
- Create scheduled examinations with Google Forms links and manage student assignments.
- Start and end monitoring, review live activity, and export examination reports as CSV files.

### Student Chrome Extension

- Register and sign in with a Student account.
- Find assigned examinations in **My Examinations** or by entering an examination code.
- Give consent before opening a monitored examination, rejoin eligible interrupted attempts, and declare a submission when finished.

### Real-Time Monitoring and Data Management

- Socket.IO updates the Teacher Website as students connect and activity is recorded.
- The backend checks assignments and consent before starting an attempt. MySQL stores accounts, enrollments, examinations, attempts, activity, and submission declarations.
- The extension queues recorded activity locally when it cannot reach the backend and retries delivery.

## 3. Technologies Used

| Technology | Purpose |
| --- | --- |
| HTML, CSS, and JavaScript | Teacher Website and Student popup |
| Chrome Extensions Manifest V3 | Extension popup, background worker, and Google Forms content script |
| Node.js and Express | Local server and REST API |
| MySQL and mysql2 | Data storage and database access |
| Socket.IO | Live monitoring updates |
| Argon2 | Password hashing |

## 4. Project Structure

```text
E-Watch/
├── backend/
│   ├── database/migrations/
│   ├── scripts/
│   ├── src/
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── package-lock.json
├── frontend/
│   ├── teacher-web/          # Website, styles, scripts, and assets
│   └── student-extension/    # Manifest, popup, scripts, assets, and tests
├── .gitignore
└── README.md
```

## 5. Requirements

- Windows PowerShell for the commands below
- Node.js 22.21 or newer and npm
- MySQL 8 and access to a MySQL administrator for initial setup
- Google Chrome 120 or newer with permission to load unpacked extensions
- Internet access to install dependencies and open Google Forms

## 6. Installation and Setup

### Download the project and install dependencies

Download the repository as a ZIP and extract it, or clone it using Git. Open PowerShell in the folder containing this README.

```powershell
npm.cmd --prefix backend ci
```

### Set up MySQL

Start MySQL. For a new installation, run the following SQL as a MySQL administrator. Replace the password placeholders with private passwords. If you already have an E-Watch database, keep it and use your existing accounts.

```sql
CREATE DATABASE ewatch CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE USER 'ewatch_app'@'localhost' IDENTIFIED BY '<runtime-password>';
GRANT SELECT, INSERT, UPDATE, DELETE ON ewatch.* TO 'ewatch_app'@'localhost';

CREATE USER 'ewatch_migrate'@'localhost' IDENTIFIED BY '<migration-password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, TRIGGER
  ON ewatch.* TO 'ewatch_migrate'@'localhost';
```

### Create the backend configuration

Copy the template if you do not already have a private configuration, then generate a session secret.

```powershell
if (!(Test-Path -LiteralPath backend/.env)) {
    Copy-Item -LiteralPath backend/.env.example -Destination backend/.env
}
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

In `backend/.env`, set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` for the runtime account. For a new installation, use the generated value for `SESSION_SECRET`. Keep your existing secret if the app is already configured. Keep `backend/.env` private.

### Run the database migrations

From the project root, temporarily use the migration account in PowerShell.

```powershell
$migrationCredential = Get-Credential -UserName 'ewatch_migrate' -Message 'MySQL migration account'
try {
    $env:DB_USER = $migrationCredential.UserName
    $env:DB_PASSWORD = $migrationCredential.GetNetworkCredential().Password
    npm.cmd --prefix backend run migrate
    if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
} finally {
    Remove-Item Env:DB_USER, Env:DB_PASSWORD -ErrorAction SilentlyContinue
    $migrationCredential = $null
}
```

The migration runner skips files that were already applied and have matching checksums. If MySQL reports error 1419 when creating a trigger, ask the MySQL administrator to run the migration.

### Install the extension and set its origin

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `frontend/student-extension`.
3. Copy the extension ID. In `backend/.env`, set `ALLOWED_ORIGINS` to include the exact Teacher Website origin, `http://127.0.0.1:5500`, and `chrome-extension://<your-extension-id>`. Separate the origins with a comma.
4. Pin E-Watch to the Chrome toolbar.

### Start the backend and Teacher Website

From the project root, run the backend in one PowerShell window:

```powershell
npm.cmd --prefix backend start
```

In a second PowerShell window, start the Teacher Website:

```powershell
npm.cmd --prefix backend run serve:teacher
```

## 7. Running the System

Keep MySQL running and leave both PowerShell windows open. Open the Teacher Website at [http://127.0.0.1:5500](http://127.0.0.1:5500). Open the Student app by clicking E-Watch in the Chrome toolbar. The [API readiness check](http://127.0.0.1:3000/ready) confirms that the backend can reach MySQL. Restart the backend after editing `backend/.env`.

Register through each app. On the Teacher Website, create a class and enroll the registered student using their email and student number. When you create a scheduled examination, current active enrollments receive assignments. Use **Manage Assignments** to add eligible students who enroll later. Start monitoring before a student joins. The student can finish and declare submission from the extension, and the teacher can end monitoring and review the report.

## 8. Notes and Limitations

- The default setup uses loopback addresses. Run MySQL, the backend, the Teacher Website, and the Student extension on the same computer.
- Monitoring requires Chrome and student consent. It records events such as tab switches, window focus and size changes, detectable fullscreen exits, and navigation or closure of the examination tab. It does not read answers, capture the screen, or apply penalties.
- Students submit the actual Google Form themselves. E-Watch records their declaration as self-reported and cannot verify Google Forms receipt. Google account linking is unnecessary for this workflow.
- The local setup does not send password reset or email verification messages.
