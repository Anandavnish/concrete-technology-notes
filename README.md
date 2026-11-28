# Concrete Technology Exam Short Notes & Revision Portal 🏗️📚
> **Civil Engineering 3rd Semester — Mid Sem Exam Revision**  
> Curated Short Notes, Formula Sheets, and High-Yield Audio Summaries

A fast, lightweight, and clean academic study portal designed specifically for students preparing for the **Concrete Technology** Mid Semester Exam. Built with pure Vanilla HTML, CSS, and JavaScript with zero backend dependencies, ready for **1-click GitHub Pages hosting** or local offline usage.

---

## 🌟 Key Features

1. **Target Exam Date & Live Countdown**:
   - Configured for **04 December 2026** (Mid Semester Exam).
   - Real-time countdown timer automatically transitions across adaptive precision tiers (days, hours, minutes, seconds).
   - High-contrast visual urgency badge when within 48 hours.

2. **Decoupled "Download" vs "View in Drive"**:
   - **Download PDF / MP3**: Triggers immediate direct download of the file to the student's device via Google Drive's direct content-disposition download endpoint.
   - **View in Drive**: Opens the attached file inside Google Drive's full-featured web viewer (or launches the native Google Drive App on Android/iOS via deep link intents).

3. **Flexible & Configurable Revision Parts**:
   - Not decided on the exact number of parts or PDFs yet? No problem!
   - Default modular architecture supports 0 to N parts seamlessly.
   - The Maintainer Admin Workspace includes **+ Add New Revision Part** and **Delete Part** controls so you can expand or prune parts anytime without touching code.
   - Blank or pending parts display animated micro-spinners and shimmering "In preparation" placeholders.

4. **Embedded Audio Revision Player**:
   - Built-in audio player with speed controls (`0.75x`, `1.0x`, `1.25x`, `1.5x`, `2.0x`), waveform visualizer, scrubber, and Google Drive audio streaming.

5. **Study Progress Tracker**:
   - Checkboxes allow students to mark each part as "Reviewed". Progress is calculated in real-time and persisted in `localStorage`.

6. **Dedicated Maintainer Admin Workspace**:
   - Access via `admin.html` (or click "Admin Workspace" in the footer).
   - Can be used in **Local / Offline Mode** (edit and export updated `content.json` with 1 click) or **GitHub REST API Mode** (commit changes directly to your GitHub repository using a Personal Access Token).

---

## 🚀 Quick Start / Local Preview

To preview the portal on your computer:
1. Open `index.html` directly in any web browser (Chrome, Edge, Firefox, Safari).
2. Or run a lightweight local server:
   ```bash
   npx -y serve .
   ```
   or with Python:
   ```bash
   python -m http.server 8000
   ```
3. Open `http://localhost:8000` in your browser.

---

## 📁 How to Add or Update Google Drive Links

When you upload your PDF short notes or MP3 summaries to Google Drive:
1. Right-click the file in Google Drive &rarr; click **Share** &rarr; **Share**.
2. Under *General Access*, change from *Restricted* to **"Anyone with the link"** (Role: *Viewer*).
3. Click **Copy link** (e.g. `https://drive.google.com/file/d/1A2B3C.../view?usp=sharing`).
4. Open `admin.html` on your portal, paste the link into the desired Revision Part:
   - The status turns **Ready** automatically.
   - Click **View** to test viewing the file in Drive.
   - Click **DL** to test immediate direct file download.
5. Click **Publish Changes** (or **Export content.json**).

---

## ⚙️ Project Structure

```text
├── index.html              # Main public student revision portal
├── admin.html              # Maintainer admin workspace
├── css/
│   └── style.css           # Clean minimalist academic design system & theme
├── js/
│   ├── app.js              # Portal logic, countdown, audio player, download/view
│   └── admin-page.js       # Admin workspace, part editor, GitHub API sync
├── data/
│   ├── default-content.js  # Embedded fallback course data (instant render on file://)
│   └── content.json        # Dynamic JSON data source
├── .gitignore              # Git ignore rules
└── README.md               # Documentation
```
