# yukianimecodex — LLMSwitcher & Yuki Suou VTuber Codex Chat

Ekstensi VS Code yang menggabungkan **Codex Account Switcher + Live Quota Monitor** dengan **2D VTuber Yuki Suou AI Coding Companion** berbasis OpenAI Codex CLI (`codex`).

> **Disclaimer:** Proyek *fan-made* non-komersial & gratis untuk komunitas. Karakter Yuki Suou adalah milik pemegang hak cipta asli (*Tokidoki Bosotto Russia-go de Dereru Tonari no Alya-san*).

## Fitur Utama
- **Codex Account Switcher & Quota Tracker:** Simpan/ganti akun Codex (`~/.codex/auth.json`) dengan cepat dan pantau kuota harian/mingguan langsung dari Status Bar & Dashboard.
- **2D VTuber Yuki Suou Live Rig:** Ekspresi reaktif, lip-sync, eye tracking ke kursor, background pilihan (Cafeteria, Station, Ocean, Sakura, Cyber, Study, Midnight, atau Custom Image).
- **Suara Indonesia & Jepang:** Otomatis memakai **Edge Neural Female TTS (`id-ID-GadisNeural` / `ja-JP-NanamiNeural`)** tanpa setup tambahan, serta mendukung server **RVC Voice Cloning** opsional lewat Kaggle/Colab (`colab/Yuki_Suou_RVC_Kaggle.ipynb`).
- **Mode Build, Auto-Test, Review & 39 Built-in Skills:**
  - `💬 Chat Biasa` — Tanya jawab cepat tanpa instruksi tambahan.
  - `🛠️ Build + Auto-Test` — Otomatis memakai **39 skill bawaan** (`skills/plugins` — Core, UI/UX, Animation, Backend API, Cyber Security) plus skill lokal dari `.agents/plugins` / `.agents/skills` jika ada di workspace, lalu menjalankan tes otomatis (`🧪 Test`).
  - `🐛 Cari Bug & Saran UI` — Audit bug, keamanan, dan saran perbaikan tampilan.
- **Share Screen / Cek Tampilan Web (`🌐 Web` & `📎 Foto`):** Buka URL lokal di VS Code Simple Browser sekaligus capture screenshot ke Codex (`codex -i`) — mendukung Windows, macOS, & Linux.
- **Kartu Pilihan Interaktif + Preview & Markdown Rapi:** Jika AI menawarkan beberapa opsi desain, tampil sebagai kartu preview visual yang bisa langsung diklik, lengkap dengan indikator loading proses dan format Markdown bersih.
- **History Percakapan, Mode Tidur (`😴`), & Hemat Kredit (`🔍`):** Simpan/buka/hapus riwayat chat, aktifkan Mode Tidur agar bot hanya membalas saat diajak chat, atur Auto Cari Problem (`🔍`, default OFF untuk hemat kredit), serta buka panel kanan (`⇄`).

## Prasyarat
1. **VS Code** `^1.85.0`
2. **OpenAI Codex CLI** (`codex` / `codex.exe`) sudah terinstall dan login (`~/.codex/auth.json`)

## Cara Install
### Opsi 1: Dari file `.vsix` (GitHub Releases)
1. Download `codex-account-switcher-*.vsix` dari halaman **Releases**.
2. Di VS Code tekan `Ctrl + Shift + P` → **Extensions: Install from VSIX...** → pilih file `.vsix`.

### Opsi 2: Build dari Source
```bash
npm install
npm run compile
npx @vscode/vsce package
```
Lalu install file `.vsix` yang dihasilkan lewat **Extensions: Install from VSIX...**.

## Screenshots

| Yuki Chat & Ekspresi | Mode Tidur (`😴`) |
| :---: | :---: |
| ![Yuki Chat](docs/screenshots/02-yuki-chat.jpg) | ![Mode Tidur](docs/screenshots/03-yuki-sleep-mode.jpg) |

| Mode & Skill Selector | Riwayat Percakapan |
| :---: | :---: |
| ![Skills Dropdown](docs/screenshots/01-skills-dropdown.png) | ![Chat History](docs/screenshots/04-chat-history.jpg) |

### LLMSwitcher Quota & Usage Dashboard
![Dashboard Usage](docs/screenshots/05-dashboard-usage.png)

### Background Themes
| Cafeteria | Station | Ocean | Cyber |
| :---: | :---: | :---: | :---: |
| ![Cafeteria](docs/screenshots/06-bg-cafeteria.jpg) | ![Station](docs/screenshots/07-bg-station.jpg) | ![Ocean](docs/screenshots/08-bg-ocean.jpg) | ![Cyber](docs/screenshots/09-bg-cyber-menu.png) |


