"""task.erpsystempdam.com auto-login: creds -> Login -> reCAPTCHA checkbox -> Continue."""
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
frame = page.get_frame(anchor)
box = frame.ele(".recaptcha-checkbox-border", timeout=15)
box.click()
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
