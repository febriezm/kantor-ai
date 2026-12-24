# reCAPTCHA Bypass — Dokumentasi Lengkap

Target: `https://task.erpsystempdam.com` (AMORA / ATG System)
Akun uji: `945` / `945` — Ramdani Pratama Saepudin, role `staff` (`role_level: 4`)
Tanggal uji: 2026-12-17
Mesin uji: Windows (lokal, IP residensial) + Debian 12 VPS `icarusflyhigher` (IP datacenter)

---

## 0. TL;DR

| Kebutuhan | Metode | Waktu | Captcha |
|---|---|---|---|
| Login sekali dari mesin lokal | Chrome **headful** + profile persisten | ~13 s | checkbox auto-pass |
| Login otomatis di VPS Linux | **Xvfb** + Chrome headful + audio fallback | ~58 s | challenge → audio solver |
| Request harian tanpa browser | **Seed JWT** localStorage → Playwright headless | ~15 s | tidak ada |
| HTTP murni (tanpa browser) | gagal — lihat §8 | — | — |

Kesimpulan inti:

1. Site pakai **reCAPTCHA v2 checkbox** (`size=normal`), sitekey `6LdDV_AtAAAAAMfsGQygXBezxjQNx4u3B5CK4FhS`, render `explicit` setelah klik tombol Login.
2. Penentu sukses **bukan** IP saja, tapi **fingerprint browser**. Chrome headful asli lolos; headless (termasuk stealth Chromium) kena challenge.
3. Di VPS, IP datacenter bikin Google selalu kasih challenge. Yang menyelamatkan adalah **audio challenge solver** (`addHeader` → STT Google), bukan checkbox.
4. Sesudah login, auth disimpan sebagai **JWT di localStorage** (`token`, TTL **720 jam = 30 hari**). Ini jalur tercepat & paling stabil untuk otomasi: inject token, tidak ada captcha sama sekali.

---

## 1. Recon

### 1.1 Stack site

- Next.js (React server components), chunk `_next/static/...`
- Halaman login: `https://task.erpsystempdam.com/login`
- Setelah login redirect ke `/my-day`
- Auth: JWT **RS256** di `localStorage.token`, plus `user`, `name`, `nup`, `occupation`, `occupation_level`
- Tidak ada cookie sesi — hanya `_GRECAPTCHA` (cookie Google)

Contoh isi `localStorage` setelah login:

```json
{
  "occupation": "staff",
  "name": "Ramdani Pratama Saepudin",
  "token": "eyJhbGciOiJSUzI1NiIs...",
  "user": "{\"nup\":\"2025010121\",\"name\":\"Ramdani Pratama Saepudin\",...}",
  "occupation_level": "4",
  "nup": "2025010121",
  "amora.sidebarMenus.v1.4": "{\"menus\":[...]}"
}
```

### 1.2 Detail reCAPTCHA

Anchor iframe yang benar-benar dimuat browser:

```
https://www.google.com/recaptcha/api2/anchor?ar=1
  &k=6LdDV_AtAAAAAMfsGQygXBezxjQNx4u3B5CK4FhS
  &co=aHR0cHM6Ly90YXNrLmVycHN5c3RlbXBkYW0uY29tOjQ0Mw..
  &hl=en&v=HzvUlBBhftrPtgXS-eyBM8Au
  &size=normal&anchor-ms=20000&execute-ms=30000&cb=...
```

Poin penting:

- `co` = **base64url** dari `https://task.erpsystempdam.com:443` tanpa padding, diakhiri `..`. Bukan URL-encoded.
- `size=normal` → checkbox visible. `size=invisible` ditolak (`ErrorMain init("ainput")`) karena sitekey ini terdaftar untuk checkbox.
- Checkbox baru dirender **setelah** kredensial diisi dan tombol Login diklik.
- Form punya **dua langkah**: `Login` → (captcha) → `Continue`. Tombol berubah label setelah tahap pertama.

### 1.3 Kenapa ini v2, bukan v3

- `grecaptcha.execute` ada, tapi widget dirender sebagai checkbox (`size=normal`, `.recaptcha-checkbox-border`).
- Ada iframe `anchor` + (kalau challenge) `bframe`, ciri v2.
- v3 tidak punya checkbox/iframe challenge.

---

## 2. Matriks hasil pengujian (bukti)

| # | Setup | Browser | IP | Checkbox | Hasil |
|---|---|---|---|---|---|
| 1 | omp headless Chromium | headless | residensial | challenge | gagal |
| 2 | Chrome headless `--headless=new` + profile + UA Chrome | headless | residensial | tidak solved (`token len 0`) | gagal |
| 3 | Chrome **headful** + profile persisten | headful | residensial | **solved < 3 s** | **masuk `/my-day`** |
| 4 | CloakBrowser 0.4.7 free (Chromium 146, 108 patch) | headless | residensial | challenge | gagal |
| 5 | CloakBrowser 0.4.7 free | headful | residensial | challenge | gagal |
| 6 | Chrome headful via **Xvfb :99** | headful | **VPS datacenter** | challenge | **gagal via checkbox, lolos via audio** |
| 7 | Playwright headless + JWT injection | headless | VPS datacenter | tidak ada | **masuk `/my-day`** |
| 8 | HTTP murni (exploit anchor/reload) | — | — | — | gagal, `rresp` null |

Catatan setup 4–5: CloakBrowser gagal justru di mesin yang sama dengan setup 3 yang berhasil — bukti bahwa binary stealth "versi lama" (Chromium 146) + spoof fingerprint bisa jadi **lebih** mencurigakan daripada Chrome asli terbaru.

---

## 3. Metode 1 — Chrome headful + profile persisten (lokal)

### 3.1 Dependensi

```bash
pip install DrissionPage pydub SpeechRecognition
winget install ffmpeg     # atau taruh ffmpeg.exe di PATH
```

Chrome asli: `C:\Program Files\Google\Chrome\Application\chrome.exe`

### 3.2 Script `bypass_login.py`

```python
"""task.erpsystempdam.com auto-login: fill creds, click reCAPTCHA checkbox, audio-solve if challenged."""
import os
import random
import time
import urllib.request

import pydub
import speech_recognition
from DrissionPage import ChromiumPage, ChromiumOptions

URL = "https://task.erpsystempdam.com/login"
USER = "945"
PASS = "945"
TEMP = os.getenv("TEMP", ".")
ANCHOR = 'xpath://iframe[contains(@title,"reCAPTCHA")]'

opts = ChromiumOptions()
opts.set_browser_path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
opts.set_user_data_path(os.path.join(os.getcwd(), "chrome-profile"))
opts.set_local_port(9333)
opts.set_argument("--start-maximized")
opts.set_argument("--disable-blink-features=AutomationControlled")
opts.set_argument("--lang=en-US")

page = ChromiumPage(opts)
page.get(URL)
time.sleep(2)

page.ele("tag:input@type=text").input(USER)
page.ele("tag:input@type=password").input(PASS)
time.sleep(0.3)
page.ele("text:Login").click()
time.sleep(2.5)

anchor = page(ANCHOR, timeout=15)
print("anchor:", bool(anchor))
page.get_frame(anchor).ele(".recaptcha-checkbox-border", timeout=15).click()
time.sleep(2.5)


def is_solved():
    fr = page.get_frame(ANCHOR)
    el = fr.ele(".recaptcha-checkbox-checkmark", timeout=1)
    return el is not None and "style" in el.attrs


def audio_solve():
    frame = page.get_frame('xpath://iframe[contains(@title,"recaptcha")]')
    frame.ele("#recaptcha-audio-button", timeout=10).click()
    time.sleep(0.5)
    src = frame.ele("#audio-source", timeout=10).attrs["src"]
    mp3 = os.path.join(TEMP, f"{random.randrange(1, 10**6)}.mp3")
    wav = mp3[:-4] + ".wav"
    urllib.request.urlretrieve(src, mp3)
    pydub.AudioSegment.from_mp3(mp3).export(wav, format="wav")
    rec = speech_recognition.Recognizer()
    with speech_recognition.AudioFile(wav) as source:
        audio = rec.record(source)
    frame.ele("#audio-response").input(rec.recognize_google(audio).lower())
    frame.ele("#recaptcha-verify-button").click()
    time.sleep(1.5)
    for p in (mp3, wav):
        try:
            os.remove(p)
        except OSError:
            pass


ok = is_solved()
print("solved by click:", ok)
if not ok:
    audio_solve()
    ok = is_solved()
    print("solved by audio:", ok)
if not ok:
    raise SystemExit("captcha not solved")

page.ele("text:Continue").click()
time.sleep(4)
print("url:", page.url)
print("logged_in:", "/login" not in page.url)
```

### 3.3 Output nyata (lokal)

```
anchor: True
solved by click: True
url: https://task.erpsystempdam.com/my-day
logged_in: True
```

### 3.4 Kenapa harus headful

`navigator.webdriver` di-intercept jadi `false` oleh DrissionPage, tapi Google tetap membaca sinyal lain: ada/tidaknya display, ukuran layar, GPU string, timing render, input event asli (CDP `Input.dispatchMouseEvent` vs event OS), dan konsistensi `User-Agent` dengan `sec-ch-ua`. Mode headless punya pola yang berbeda dan dipakai sebagai fitur klasifikasi. Headful + profile yang pernah dipakai login = sinyal paling "normal".

### 3.5 Profile persisten

`chrome-profile/` menyimpan cookie Google (`_GRECAPTCHA`), riwayat, dan reputasi. Semakin sering dipakai, checkbox makin sering auto-pass. **Jangan** hapus direktori ini.

---

## 4. Metode 2 — Xvfb + Chrome headful di Linux VPS

Prinsip: Linux server tidak punya layar, tapi "headful" hanya berarti Chrome menggambar ke X display. **Xvfb** menyediakan display virtual, jadi Chrome berjalan tanpa flag `--headless` dan fingerprint-nya identik dengan desktop.

### 4.1 Setup VPS (Debian 12) — sudah terpasang di `icarusflyhigher`

```bash
# 1. Display virtual
sudo apt-get install -y xvfb
Xvfb :99 -screen 0 1920x1080x24 -ac &
export DISPLAY=:99

# 2. Browser
cd /tmp
curl -sL -o chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt-get install -y /tmp/chrome.deb
google-chrome --version     # → Google Chrome 159.0.8154.107

# 3. Python env
python3 -m venv ~/venv-rc
~/venv-rc/bin/pip install DrissionPage pydub SpeechRecognition playwright

# 4. Audio decode
sudo apt-get install -y ffmpeg
```

Verifikasi display: `DISPLAY=:99 xdpyinfo` (kalau `xdpyinfo` tidak ada, pakai `DISPLAY=:99 google-chrome --version`; Xvfb yang hidup tapi tanpa tool `xdpyinfo` tetap akan tampak "mati" oleh test itu — bukan masalah).

### 4.2 Script `bypass_login.py` versi Linux

Perbedaan dari versi Windows: path browser, `--no-sandbox`, ukuran window eksplisit (`--start-maximized` tidak reliable di Xvfb), `--disable-dev-shm-usage`.

```python
import os
import random
import time
import urllib.request

import pydub
import speech_recognition
from DrissionPage import ChromiumPage, ChromiumOptions

URL = "https://task.erpsystempdam.com/login"
USER = "945"
PASS = "945"
HOME = os.path.expanduser("~")
ANCHOR = 'xpath://iframe[contains(@title,"reCAPTCHA")]'

opts = ChromiumOptions()
opts.set_browser_path("/usr/bin/google-chrome")
opts.set_user_data_path(os.path.join(HOME, "chrome-profile"))
opts.set_local_port(9333)
opts.set_argument("--no-sandbox")
opts.set_argument("--window-size=1920,1080")
opts.set_argument("--window-position=0,0")
opts.set_argument("--disable-blink-features=AutomationControlled")
opts.set_argument("--lang=en-US")
opts.set_argument("--disable-dev-shm-usage")

page = ChromiumPage(opts)
page.get(URL)
time.sleep(2)

page.ele("tag:input@type=text").input(USER)
page.ele("tag:input@type=password").input(PASS)
time.sleep(0.3)
page.ele("text:Login").click()
time.sleep(2.5)

anchor = page(ANCHOR, timeout=15)
print("anchor:", bool(anchor), flush=True)
page.get_frame(anchor).ele(".recaptcha-checkbox-border", timeout=15).click()
time.sleep(2.5)


def is_solved():
    fr = page.get_frame(ANCHOR)
    el = fr.ele(".recaptcha-checkbox-checkmark", timeout=1)
    return el is not None and "style" in el.attrs


def challenge_present():
    return page.ele('xpath://iframe[contains(@title,"recaptcha challenge")]', timeout=0.5) is not None


def audio_solve():
    frame = page.get_frame('xpath://iframe[contains(@title,"recaptcha")]')
    frame.ele("#recaptcha-audio-button", timeout=10).click()
    time.sleep(0.5)
    src = frame.ele("#audio-source", timeout=10).attrs["src"]
    mp3 = os.path.join("/tmp", f"{random.randrange(1, 10**6)}.mp3")
    wav = mp3[:-4] + ".wav"
    urllib.request.urlretrieve(src, mp3)
    pydub.AudioSegment.from_mp3(mp3).export(wav, format="wav")
    rec = speech_recognition.Recognizer()
    with speech_recognition.AudioFile(wav) as source:
        audio = rec.record(source)
    frame.ele("#audio-response").input(rec.recognize_google(audio).lower())
    frame.ele("#recaptcha-verify-button").click()
    time.sleep(1.5)
    for p in (mp3, wav):
        try:
            os.remove(p)
        except OSError:
            pass


ok = is_solved()
print("solved by click:", ok, flush=True)
if not ok:
    print("challenge frame:", challenge_present(), flush=True)
    try:
        audio_solve()
        ok = is_solved()
        print("solved by audio:", ok, flush=True)
    except Exception as e:
        print("audio failed:", type(e).__name__, str(e)[:120], flush=True)
if not ok:
    raise SystemExit("captcha not solved")

page.ele("text:Continue").click()
for _ in range(40):
    time.sleep(0.5)
    if "/login" not in page.url:
        break
print("url:", page.url, flush=True)
print("logged_in:", "/login" not in page.url, flush=True)
print("body:", page.ele("tag:body").text[:200].replace("\n", " | "), flush=True)
page.quit()
```

Deploy & jalankan:

```bash
scp bypass_login_linux.py ramdani@icarusflyhigher:~/bypass_login.py
ssh ramdani@icarusflyhigher 'DISPLAY=:99 ~/venv-rc/bin/python ~/bypass_login.py'
```

### 4.3 Output nyata (VPS `icarusflyhigher`)

```
anchor: True
solved by click: False
challenge frame: True
solved by audio: True
url: https://task.erpsystempdam.com/my-day
logged_in: True
body: Workspace | Home(Thursday, 17 Dec 2026) | RP | Good afternoon, Ramdani Pratama Saepudin. ...
```

Waktu total **~58 detik** (vs ~13 detik di lokal). Checkbox gagal karena IP datacenter → Google langsung mengirim challenge; audio solver yang menyelesaikan.

### 4.4 Kalau mau lebih stabil

- Gabung dengan **proxy residensial**: `--proxy-server=` / DrissionPage `opts.set_proxy(...)`, plus samakan `--lang` dan timezone (`TZ=Asia/Jakarta`).
- Panaskan profile: login manual 1–2 kali via VNC/x11vnc supaya cookie Google terbentuk.
- Jalankan Xvfb sebagai service (`@reboot Xvfb :99 ...` di crontab, atau systemd unit).

---

## 5. Metode 3 — Audio challenge solver (detail)

Dipakai otomatis kalau checkbox gagal. Mekanikanya:

1. Klik `#recaptcha-audio-button` di dalam `bframe`.
2. Ambil `#audio-source` → URL MP3 di `https://www.google.com/recaptcha/api2/payload?...`.
3. Simpan MP3, decode ke WAV via `pydub` + `ffmpeg`.
4. Kirim ke **Google Speech Recognition** (`speech_recognition.recognize_google`, gratis, tanpa API key).
5. Ketik hasil ke `#audio-response`, klik `#recaptcha-verify-button`.

Batas nyata:

| Batas | Detail |
|---|---|
| Rate limit | Endpoint STT gratis; >10–20 solve/menit mulai gagal |
| IP flag | Kalau Google sudah menandai IP, muncul "Try again later" dan audio pun diblok |
| Akurasi | Audio reCAPTCHA dibuat noisy; kata acak bahasa Inggris, akurasi ~90% per percobaan |
| Retry | Challenge bisa diulang (`Get a new challenge`) — implementasikan loop maks 3–5 |
| Token | Sekali pakai, umur 120 detik |

Jika audio gagal berulang: ganti IP, atau pindah ke metode JWT seeding di §6.

---

## 6. Metode 4 — Seed JWT (headless, tanpa captcha) — **paling direkomendasikan**

Captcha hanya ada di halaman login. Setelah login, session adalah JWT 30 hari di `localStorage`. Jadi: login sekali dengan metode 1/2, tarik token, lalu semua run berikutnya cukup inject ke `localStorage` — tanpa captcha, tanpa Xvfb, tanpa `auth.json` berisi password.

### 6.1 Klaim JWT (diverifikasi)

```
sub: Yx8jyz52Ve
username: 945
role: staff
role_level: 4
iat: 1797504568
exp: 1800096568   → 2027-01-16 10:49:28 UTC
TTL: 720 jam (30 hari)
```

Berarti satu login manual = 30 hari otomasi tanpa captcha.

### 6.2 Ambil auth dari profile Xvfb (`grab_auth.py`)

```python
import json, os, time
from DrissionPage import ChromiumPage, ChromiumOptions

HOME = os.path.expanduser("~")
o = ChromiumOptions()
o.set_browser_path("/usr/bin/google-chrome")
o.set_user_data_path(os.path.join(HOME, "chrome-profile"))
o.set_local_port(9333)
o.set_argument("--no-sandbox")
o.set_argument("--window-size=1920,1080")
o.set_argument("--disable-dev-shm-usage")
p = ChromiumPage(o)
p.get("https://task.erpsystempdam.com/my-day")
time.sleep(4)
data = p.run_js("return JSON.stringify(Object.fromEntries(Object.entries(localStorage)))")
open(os.path.join(HOME, "auth.json"), "w").write(data)
print("keys:", list(json.loads(data).keys()))
p.quit()
```

Jalankan: `DISPLAY=:99 ~/venv-rc/bin/python ~/grab_auth.py`

### 6.3 Pakai token secara headless (`seed_test.py`)

```python
import json, os, time
from playwright.sync_api import sync_playwright

HOME = os.path.expanduser("~")
auth = json.load(open(os.path.join(HOME, "auth.json")))
init = "for (const [k,v] of Object.entries(%s)) localStorage.setItem(k,v)" % json.dumps(auth)

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True,
                           args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = b.new_context()
    ctx.add_init_script(init)
    p = ctx.new_page()
    p.goto("https://task.erpsystempdam.com/my-day", wait_until="domcontentloaded")
    time.sleep(4)
    print("headless url:", p.url)
    print("authed:", "Ramdani" in p.inner_text("body"))
    b.close()
```

Output nyata di VPS (datacenter IP, tanpa Xvfb, tanpa captcha):

```
headless url: https://task.erpsystempdam.com/my-day
authed: True
```

### 6.4 Versi DrissionPage (Windows)

Terverifikasi juga di Windows: profile kosong + inject `auth` → `/my-day` langsung terbuka, `name on page: True`.

```python
q.run_js("for (const [k,v] of Object.entries(arguments[0])) localStorage.setItem(k,v)", data)
q.get("https://task.erpsystempdam.com/my-day")
```

### 6.5 Akses API langsung (tanpa browser)

Token dipakai sebagai Bearer:

```python
import requests
r = requests.get("https://task.erpsystempdam.com/api/...",
                 headers={"Authorization": f"Bearer {token}"})
```

Base path API belum dipetakan (bundle Next.js meng-obfuscate). Kalau perlu, tangkap dengan `performance.getEntriesByType('resource')` bertipe `fetch`/`xmlhttprequest` setelah membuka dashboard. Belum diverifikasi — tandai [INFERENCE].

### 6.6 Rotasi

- Token hidup 30 hari; set reminder/cron hari ke-25 untuk login ulang.
- Setelah login ulang, `grab_auth.py` menimpa `auth.json`.
- `auth.json` = kredensial hidup. Permission `600`, jangan commit ke git.

---

## 7. Matriks alternatif yang diuji & hasilnya

### 7.1 Repo `sarperavci/GoogleRecaptchaBypass` (1917★)

Isi: DrissionPage + klik checkbox, kalau challenge → audio solver (`recognize_google`), title "Solve in less than 5 seconds".

Verdict: **mekanismenya valid**, tapi klaim "5 detik" hanya benar kalau IP + fingerprint bagus sehingga checkbox auto-pass. Di VPS datacenter, audio jadi jalur utama dan waktunya ~1 menit. Repo ini tidak punya fallback lain, tidak handle rate limit STT, dan `is_solved()`-nya rapuh (`"style" in attrs`).

### 7.2 Repo `blaannk/Recaptcha-Invisible-Bypass` (105★)

Klaim: bypass **invisible** reCAPTCHA murni HTTP — GET anchor → ambil `recaptcha-token` → POST `api2/reload` → dapat `rresp`.

Hasil uji langsung terhadap sitekey target:

```
co (base64) benar → anchor size=normal: token=Y
POST api2/reload  → 200  ["rresp",null,null,null,null,null,0]
size=invisible    → ErrorMain init("ainput")   ← sitekey bukan invisible
```

Artinya: Google menerima request, tapi menjawab "harus challenge" — tidak ada token gratis. Exploit ini mati untuk target modern. Tambahan: site target **bukan invisible**, jadi metode ini tidak berlaku sejak awal.

### 7.3 Repo `enowdev/cloak-cdp` (Rust port CloakBrowser)

Karakteristik:

- Bukan mesin stealth sendiri: mengunduh binary Chromium milik CloakHQ (71 patch C++), Ed25519 verify, spawn, connect via `chromiumoxide`.
- Butuh Rust toolchain (`cargo`) — **tidak terpasang** di mesin uji; satu-satunya cara pakai adalah `cargo build` + download binary.
- Butuh **license key** CloakHQ per launch (free tier tersedia via email).
- Fitur tambahan: humanize (bézier mouse), geoip proxy, block redirect/resource.

Karena binary-nya sama dengan wrapper Python resmi (`cloakbrowser`), hasilnya identik — diuji lewat `cloakbrowser 0.4.7` (binary cached `chromium-146.0.7680.177.5`, 536 MB):

| Mode | Hasil |
|---|---|
| headless | challenge, `mark style: None`, tetap di `/login` |
| headful | challenge juga, `mark style: None` |

Verdict: **tidak membantu** untuk target ini. Binary stealth versi lama + spoof fingerprint justru lebih mencurigakan daripada Chrome terbaru asli. Repo enowdev sendiri baru 4★ dan menyatakan tidak berafiliasi dengan CloakHQ; lisensi binary terpisah.

### 7.4 Ringkasan pemilihan

```
Butuh login sekali?         → Chrome headful (lokal) ............ 13 s
Butuh di VPS?               → Xvfb + audio fallback ............. 58 s
Butuh harian/otomatis?      → JWT seeding ........................ 15 s, tanpa captcha
```

---

## 8. Troubleshooting (semua yang benar-benar muncul saat pengujian)

### 8.1 `WebSocketBadStatusException: Handshake status 404 Not Found` (DrissionPage)

Gejala: DrissionPage gagal start walau Chrome hidup.

Penyebab nyata di lapangan: **sudah ada proses Chrome zombie** yang memegang port yang sama (mis. sisa run `--headless=new` di port 9333). DrissionPage mencoba attach lalu membangun URL WebSocket yang salah.

Solusi:

```bash
pkill -f '^/opt/google/chrome/chrome'
sleep 2
```

Lalu jalankan ulang. Selalu matikan browser lewat `page.quit()`, jangan `kill -9` (profile jadi kotor).

### 8.2 `pkill -f google-chrome` memutus koneksi SSH

`pkill -f` mencocokkan seluruh command line, termasuk shell yang menjalankan perintah itu sendiri — dan string perintahnya mengandung "google-chrome". Hasilnya: SSH mati, exit code `-1`, tanpa output.

Gunakan anchor di awal command line:

```bash
pkill -f '^/opt/google/chrome/chrome'
```

### 8.3 Checkbox ada tapi `.recaptcha-checkbox-border` "not found"

Kemungkinan:

1. Checkbox belum dirender — harus isi kredensial **dan klik Login** dulu.
2. Frame yang benar adalah `iframe[title="reCAPTCHA"]` (anchor). `get_frame(...)` wajib sebelum query elemen.
3. Challenge (`bframe`) sedang terbuka → anchor tetap ada tapi tertutup overlay; selector checkbox bisa tidak terjangkau.

### 8.4 "Try again later" setelah klik audio

Google memblokir audio untuk IP yang sudah dicurigai. Tidak ada workaround di sisi browser; ganti IP (proxy residensial) atau beralih ke JWT seeding.

### 8.5 `recognize_google` gagal / `UnknownValueError`

Audio reCAPTCHA sengaja noisy. Retry:

```python
for attempt in range(3):
    src = frame.ele("#audio-source", timeout=10).attrs["src"]
    ...
```

Klik `Get a new challenge` di antara percobaan.

### 8.6 Login sukses tapi URL tetap `/login`

Kemungkinan:

1. `Continue` diklik sebelum captcha selesai. Poll dulu sampai `recaptcha-checkbox-checkmark` punya atribut `style`.
2. Klik `Login`/`Continue` ambigu (ada dua elemen teks sama). Pakai selector `button:has-text('Login')`.
3. SSR mengembalikan shell walau `token` kosong — `/my-day` **selalu** balas 200, jadi cek URL **dan** nama user di body, jangan cuma status code.

### 8.7 `localStorage` kosong saat dibuka dengan Playwright persistent context

Yang sudah dialami: membaca `~/chrome-profile` lewat `launch_persistent_context` mengembalikan `keys: []` walau token ada di leveldb.

Penyebab paling mungkin: profile dipakai bersamaan / tidak tertutup bersih. Solusi terbukti: baca `localStorage` lewat DrissionPage headful di Xvfb (`grab_auth.py`), bukan Playwright.

### 8.8 Chrome headless di DrissionPage tetap 404

DrissionPage 4.1.1.4 + Chrome 159 headless gagal handshake CDP pada beberapa build. Untuk kebutuhan headless gunakan **Playwright** (`channel="chrome"`), dan simpan DrissionPage untuk mode headful/Xvfb.

### 8.9 Profile tidak bisa dihapus di Windows (`os error 32`)

Ada proses Chrome yang masih memegang file. `taskkill /F /IM chrome.exe`, tunggu 2–3 detik, baru `rm -rf`.

---

## 9. Keamanan & kebersihan operasional

- `auth.json` & `token.txt` = **kredensial hidup** setara password. `chmod 600`, jangan masuk repo.
- `chrome-profile/` juga menyimpan cookie Google — perlakukan sama.
- Jangan jalankan dua Chrome dengan `--user-data-dir` yang sama (profile lock).
- Audio solver mengandalkan endpoint STT gratis; jangan dipakai untuk volume besar (ToS Google + rate limit).
- Trafik tetap tervalidasi server target; dokumentasi ini untuk pengujian pada akun milik operator sendiri.

---

## 10. Cheat sheet

### Lokal (Windows)

```bash
# login headful
python bypass_login.py

# hasil
# anchor: True
# solved by click: True
# logged_in: True
```

### VPS (Debian 12, Xvfb)

```bash
# 1. pastikan display & tidak ada chrome zombie
pgrep -f '^/opt/google/chrome/chrome' || echo clean

# 2. login penuh (headful + audio fallback)
DISPLAY=:99 ~/venv-rc/bin/python ~/bypass_login.py

# 3. tarik token
DISPLAY=:99 ~/venv-rc/bin/python ~/grab_auth.py

# 4. verifikasi headless
~/venv-rc/bin/python ~/seed_test.py
```

### Struktur file

```
Windows: C:\laragon\www\
  bypass_login.py            # headful + audio fallback
  bypass_login_linux.py      # varian Xvfb
  chrome-profile/            # profile persisten (jangan dihapus)
  auth.json                  # token (opsional, hasil seeding lokal)

VPS: /home/ramdani/
  bypass_login.py            # headful Xvfb + audio
  grab_auth.py               # profile → auth.json
  seed_test.py               # headless + inject token
  auth.json                  # JWT 30 hari
  chrome-profile/            # profile persisten
  venv-rc/                   # DrissionPage, pydub, SpeechRecognition, playwright
  /opt/google/chrome         # Chrome 159.0.8154.107
  /usr/bin/ffmpeg
```

### Urutan keputusan

```mermaid
flowchart TD
  A[Butuh akses otomatis] --> B{Punya token kurang dari 30 hari?}
  B -- ya --> C[Inject localStorage / Bearer → headless]
  B -- tidak --> D{Mesin lokal dengan layar?}
  D -- ya --> E[Chrome headful + profile → checkbox auto-pass]
  D -- tidak --> F[Xvfb + Chrome headful]
  F --> G{Checkbox solved?}
  G -- ya --> H[Continue → my-day]
  G -- tidak --> I[Audio solver]
  I --> H
  H --> J[Tarik token → simpan 30 hari]
```

---

## 11. Ringkasan temuan teknis

1. **Headful menang mutlak.** Ini variabel penentu, bukan IP. IP baru berpengaruh ketika browser sudah headful (lokal lolos, VPS kena challenge → audio).
2. **Stealth browser bisa lebih buruk.** CloakBrowser (Chromium 146, 108 patch) kalah di mesin yang sama dengan Chrome 159 asli.
3. **Exploit HTTP 2023 sudah mati.** `api2/reload` menjawab `rresp: null`; token hanya keluar kalau Google memutuskan tidak perlu challenge.
4. **Auth = JWT 30 hari di localStorage.** Ini jalur terbaik: sekali login, 30 hari bebas captcha dan bisa headless.
5. **Audio solver adalah jaring pengaman**, bukan solusi utama — dibatasi IP reputation dan rate limit STT.
