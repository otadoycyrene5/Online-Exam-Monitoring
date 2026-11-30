# E-Watch

E-Watch helps teachers run Google Forms examinations and review browser activity with student consent. Teachers use the Teacher Website to manage examinations and review reports. Students use the Chrome extension to join assigned examinations and declare when they have submitted the form.

## Requirements

- Node.js 22.21.0 or newer with npm
- MySQL 8 or newer and access to a MySQL administrator for setup
- Google Chrome 120 or newer with permission to load unpacked extensions
- Internet access to install dependencies and open Google Forms

These commands use Windows PowerShell. Run MySQL, the backend, the Teacher Website, and Chrome on the same computer.

## Install and configure

### 1. Install dependencies

Download and extract the project ZIP or clone the repository. Open PowerShell in the project root and run the following command.

```powershell
npm.cmd --prefix backend ci --omit=dev
```

### 2. Set up MySQL

Start MySQL. For a new installation, run this SQL as a MySQL administrator. Replace the two password placeholders with private passwords. For an existing E-Watch installation, use the existing database and accounts.

```sql
CREATE DATABASE ewatch CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

CREATE USER 'ewatch_app'@'localhost' IDENTIFIED BY '<runtime-password>';
GRANT SELECT, INSERT, UPDATE, DELETE ON ewatch.* TO 'ewatch_app'@'localhost';

CREATE USER 'ewatch_migrate'@'localhost' IDENTIFIED BY '<migration-password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, TRIGGER
  ON ewatch.* TO 'ewatch_migrate'@'localhost';
```

### 3. Configure the backend

For a new installation, copy the configuration template and generate a session secret.

```powershell
if (!(Test-Path -LiteralPath backend/.env)) {
    Copy-Item -LiteralPath backend/.env.example -Destination backend/.env
}
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

In `backend/.env`, set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` to match your MySQL setup. The default connection uses `127.0.0.1:3306`, database `ewatch`, and runtime user `ewatch_app`. Set `SESSION_SECRET` to the generated value for a new installation. Keep your existing secret when reusing a configuration, and keep `backend/.env` private.

### 4. Load the student extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Select **Load unpacked** and choose `frontend/student-extension`.
3. Copy the extension ID. In `backend/.env`, set `ALLOWED_ORIGINS` to `http://127.0.0.1:5500,chrome-extension://<your-extension-id>`, replacing the placeholder with the copied ID.
4. Pin **E-Watch Student** from Chrome's Extensions menu for easy access.

### 5. Apply the database migrations

Run this from the project root. Enter the migration account password when prompted.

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

The migration runner skips migrations already applied with matching checksums. If MySQL reports error 1419 while creating a trigger, ask a MySQL administrator to run the migration with an account permitted to create triggers with binary logging enabled.

## Run E-Watch locally

Keep MySQL running. From the project root, start the backend in one PowerShell window and the Teacher Website in another. Keep both windows open.

```powershell
npm.cmd --prefix backend start
```

```powershell
npm.cmd --prefix backend run serve:teacher
```

Open the Teacher Website at [http://127.0.0.1:5500](http://127.0.0.1:5500) and open E-Watch Student from the Chrome toolbar. The [API readiness endpoint](http://127.0.0.1:3000/ready) checks the database connection. Restart the backend after editing `backend/.env`.

## Try an examination

1. Register a teacher account on the website and a student account in the extension.
2. As the teacher, create a class and enroll the registered student using their email and student number.
3. Create a scheduled examination with a Google Forms link. Active enrollments receive assignments when you create it. Use **Manage Assignments** to add eligible students who enroll later.
4. Start monitoring as the teacher. As the student, open **My Examinations** or enter the examination code. Give consent and open the form. The extension can rejoin eligible interrupted attempts.
5. Submit the form in Google Forms, then declare the submission in E-Watch. The teacher can end monitoring, review activity, and export a CSV report.

Monitoring records browser events such as tab switches, window focus changes, and leaving the examination tab. Submission declarations are self-reported. The workflow requires no Google account linking in E-Watch. The local setup has no email delivery for password resets or verification.
