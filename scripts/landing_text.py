"""Writes the front page in nine more Indian languages, and records the voice line in all eleven.

en.json, hi.json and hinglish.json are written by hand. Run this after changing them:
  python3 scripts/landing_text.py            # only the lines that are missing
  python3 scripts/landing_text.py heroOne q1 # these lines again
  python3 scripts/landing_text.py --voices   # record the voice line again
"""
import base64, json, pathlib, re, subprocess, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).parent.parent
TEXT, VOICES = ROOT / "src/lib/landing/text", ROOT / "src/lib/landing/voices"
SPEECH = json.loads((ROOT / "src/lib/voices.json").read_text())
KEY = re.search(r"^SARVAM_API_KEY=(.+)$", (ROOT / ".env").read_text(), re.M)[1].strip().strip("\"'")
LANGS = {"bn": ("Bengali", "ঀ-৿"), "ta": ("Tamil", "஀-௿"), "te": ("Telugu", "ఀ-౿"), "kn": ("Kannada", "ಀ-೿"), "ml": ("Malayalam", "ഀ-ൿ"),
         "mr": ("Marathi", "ऀ-ॿ"), "gu": ("Gujarati", "઀-૿"), "pa": ("Punjabi", "਀-੿"), "od": ("Odia", "଀-୿")}
KEEP = "ClaimBuddy, Hound mode, Sarvam AI, AI, PDF, SMS, WhatsApp, City Care Hospital"

LINE = threading.Semaphore(6)
def call(path, body):
    """Sarvam limits how many requests a minute we may send, so we wait and ask again."""
    data = json.dumps(body).encode()
    for n in range(9):
        try:
            with LINE:
                r = urllib.request.Request("https://api.sarvam.ai" + path, data, {"api-subscription-key": KEY, "Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(r, timeout=90))
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500: raise RuntimeError(f"{path}: {e.code} {e.read()[:300]}") from None
        except OSError: pass
        time.sleep(4 + 3 * n)
    raise RuntimeError(f"{path}: still refused after nine tries")

def load(code): 
    f = TEXT / f"{code}.json"
    return json.loads(f.read_text()) if f.exists() else {}
EN, HI = load("en"), load("hi")
numbers = lambda s: sorted(re.findall(r"\d+|\{n\}", s))

def fits(code, key, line):
    script = LANGS[code][1]
    return isinstance(line, str) and line.strip() and numbers(line) == numbers(EN[key]) and (key == "navHound" or key == "feedReadNote" or re.search(f"[{script}]", line)) \
        and not (code != "mr" and re.search("[ऀ-ॣ०-ॿ]", line)) and len(line) < 3 * len(EN[key]) + 20 and line.count("“") == EN[key].count("“")

def write(code, keys):
    name = LANGS[code][0]
    system = f"""You write a website in {name} for ordinary families in India. ClaimBuddy is an app that takes over a family's health insurance claim. For each key you get the English line and a Hindi line that shows the tone.
Write natural, simple {name} with {name} grammar and verbs, in the polite standard form used by good newspapers and apps. No slang and no colloquial spellings. Do not translate word for word. Address the reader politely.
Write {name} in its own script. Common words people use every day (claim, bill, report, phone, call, insurance, hospital, policy, code) may be the usual loanword in {name} script. Keep these in English letters: {KEEP}. Keep every number, {{n}}, ₹ and the curly quotes “ ” exactly.
Headings and buttons stay short. "Papa" is the father of the speaker. "desk" is the counter at a hospital or insurance company. "Hearing" (sunvai) is before an ombudsman, not listening, but the button "hear" means listen.
Reply with one JSON object that has the same keys and the {name} lines as values."""
    user = json.dumps({k: {"english": EN[k], "hindi": HI[k]} for k in keys}, ensure_ascii=False)
    r = call("/v2/chat/completions", {"model": "sarvam-105b", "reasoning_effort": "none", "temperature": 0.1, "max_tokens": 6000, "response_format": {"type": "json_object"},
                                      "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
    try: out = json.loads(r["choices"][0]["message"]["content"])
    except ValueError: return {}
    return {k: out[k].strip() for k in keys if fits(code, k, out.get(k))}

def same(code, lines):
    """Prism reads each pair again. Returns the keys that say something else."""
    qs = {k: {"type": "choice", "instructions": f"English: {EN[k]}\n{LANGS[code][0]}: {v}\nDoes the {LANGS[code][0]} line give a reader the same meaning?", "criteria": {"same": "Same meaning, freer wording is fine.", "different": "The meaning is wrong, or an important part is missing or added."}} for k, v in lines.items()}
    a = call("/v2/systemone", {"model": "sarvam-prism", "state": "Lines from the website of ClaimBuddy, a helper for health insurance claims.", "questions": qs})["answers"]
    return [k for k in lines if a[k]["choice"] != "same" and a[k]["confidence"] > 0.6]

def language(code, again):
    have = {k: v for k, v in load(code).items() if k in EN and k not in again}
    doubted = []  # lines Prism did not agree with twice: read these yourself
    for round_ in range(4):
        todo = [k for k in EN if k not in have]
        if not todo: break
        size = [18, 9, 6, 1][round_]
        with ThreadPoolExecutor(3) as pool:
            for part in pool.map(lambda ks: write(code, ks), [todo[i:i + size] for i in range(0, len(todo), size)]):
                if part:
                    wrong = same(code, part)
                    if round_ < 2: part = {k: v for k, v in part.items() if k not in wrong}
                    else: doubted += wrong
                have.update(part)
                (TEXT / f"{code}.json").write_text(json.dumps({k: have[k] for k in EN if k in have}, ensure_ascii=False, indent=2) + "\n")
    return f"{LANGS[code][0]}: {len(have)} of {len(EN)}" + (f", missing {[k for k in EN if k not in have]}" if len(have) < len(EN) else "") + (f", please read {doubted}" if doubted else "")

def voice(code):
    r = call("/text-to-speech", {"text": load(code)["voiceLine"], "language_code": f"{code}-IN", "model": SPEECH["model"], "speaker": SPEECH["speakers"][f"{code}-IN"], "output_audio_codec": "mp3", "speech_sample_rate": 24000, "enable_preprocessing": True})
    raw = base64.b64decode(r["audios"][0])
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "-", "-ac", "1", "-b:a", "40k", str(VOICES / f"{code}.mp3")], input=raw, check=True)
    return f"voice {code}: {(VOICES / f'{code}.mp3').stat().st_size // 1024} KB"

args = sys.argv[1:]
VOICES.mkdir(exist_ok=True)
with ThreadPoolExecutor(9) as pool:
    if "--voices" not in args:
        for line in pool.map(lambda c: language(c, args), LANGS): print(line, flush=True)
    codes = ["en", "hi", *LANGS]
    for line in pool.map(voice, [c for c in codes if "--voices" in args or "voiceLine" in args or not (VOICES / f"{c}.mp3").exists()]): print(line, flush=True)
