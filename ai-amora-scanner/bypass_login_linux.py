"""task.erpsystempdam.com auto-login on Linux/Xvfb: creds -> Login -> reCAPTCHA checkbox -> Continue."""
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
