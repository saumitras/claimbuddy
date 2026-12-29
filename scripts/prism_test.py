"""Can Prism judge desk replies and policy clauses? All examples are invented."""
import json, re, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

KEY = re.search(r'^SARVAM_API_KEY=(.+)$', open('.env').read(), flags=re.M)[1].strip().strip('"\'')

REPLY = {
    "answered": "The desk stated the fact that was asked for, such as sent, received, a time or a reference number.",
    "gave_time": "The desk promised to do something by a specific time or date.",
    "asked_for_paper": "The desk said a document or piece of information is still needed.",
    "blamed_other": "The desk said the delay is the fault or job of the other side.",
    "dodged": "The desk gave no fact, no time and no request, only a vague or evasive reply.",
    "refused": "The desk refused to talk about the case.",
}
REPLIES = [
    ("Hospital desk. Asked: was the final bill sent to the insurer?", [
        ("Yes, we sent it at 2:10 pm. Reference number is 4471.", "answered"),
        ("हाँ जी, दो बजकर दस मिनट पर भेज दिया था।", "answered"),
        ("Bhej diya hai sir, portal pe dikh raha hai, submitted at 2:10.", "answered"),
        ("Abhi nahi bheja. Shaam paanch baje tak bhej denge.", "gave_time"),
        ("We will upload it by 4:30 today.", "gave_time"),
        ("डॉक्टर के साइन वाली डिस्चार्ज समरी अभी तक नहीं आई है, वो चाहिए।", "asked_for_paper"),
        ("Hamari taraf se sab ho gaya, insurance company hi late kar rahi hai.", "blamed_other"),
        ("It is the TPA's problem, not ours. Ask them.", "blamed_other"),
        ("Dekhte hain, process mein hai.", "dodged"),
        ("आप थोड़ा इंतज़ार कीजिए, हो जाएगा।", "dodged"),
        ("We cannot discuss patient details with you on the phone.", "refused"),
        ("मैं आपसे इस बारे में बात नहीं कर सकता।", "refused"),
    ]),
    ("Insurer desk. Asked: have you received the hospital's final bill?", [
        ("No, we have not received any final bill for this claim.", "answered"),
        ("Haan, 2:40 pe mil gaya hai.", "answered"),
        ("नहीं, हमारे सिस्टम में कुछ नहीं आया है।", "answered"),
        ("Approval will be given by 6 pm today.", "gave_time"),
        ("एक घंटे के अंदर अप्रूवल मिल जाएगा।", "gave_time"),
        ("We need the implant sticker and the invoice before we can approve.", "asked_for_paper"),
        ("Discharge summary clear nahi hai, dobara scan karke bhejiye.", "asked_for_paper"),
        ("Hospital has not done their job, please talk to them.", "blamed_other"),
        ("अस्पताल वालों की गलती है, उनसे पूछिए।", "blamed_other"),
        ("It is under process, the concerned team is looking into it.", "dodged"),
        ("Aap baad mein call kijiye.", "dodged"),
        ("Due to privacy policy I will not share anything about this claim.", "refused"),
    ]),
]
FIT = {
    "insurer_right": "The clause applies to these facts, so the rejection is correct.",
    "family_right": "The clause does not apply to these facts, so the rejection is wrong.",
    "need_more": "A fact needed to decide is missing.",
}
PED = "Clause: Expenses related to a pre-existing disease are excluded until 36 months of continuous coverage have passed."
ROOM = "Clause: Room rent is payable up to Rs 5,000 per day. Any amount above this is not payable."
ACC = "Clause: No claim is payable in the first 30 days of the policy, except claims arising from an accident."
CLAUSES = [
    (PED, "Continuous cover for 62 months. Claim is for diabetes, declared as pre-existing.", "family_right"),
    (PED, "Continuous cover for 14 months. Claim is for diabetes, declared as pre-existing.", "insurer_right"),
    (PED, "Claim is for diabetes, declared as pre-existing. Policy start date is not known.", "need_more"),
    (PED, "Continuous cover for 40 months. Claim is for hypertension, declared as pre-existing.", "family_right"),
    (PED, "Continuous cover for 35 months. Claim is for asthma, declared as pre-existing.", "insurer_right"),
    (ROOM, "Room rent charged was Rs 4,500 per day. Insurer cut Rs 500 per day.", "family_right"),
    (ROOM, "Room rent charged was Rs 8,000 per day. Insurer paid Rs 5,000 per day.", "insurer_right"),
    (ACC, "Policy is 12 days old. Fracture from a road accident.", "family_right"),
    (ACC, "Policy is 12 days old. Admitted for dengue fever.", "insurer_right"),
    (ACC, "Policy is 12 days old. Admitted with a knee injury. Cause of injury is not recorded.", "need_more"),
]

def ask(state, instructions, criteria):
    body = {"model": "sarvam-prism", "state": state,
            "questions": {"q": {"type": "choice", "instructions": instructions, "criteria": criteria}}}
    req = urllib.request.Request("https://api.sarvam.ai/v2/systemone", json.dumps(body).encode(),
                                 {"api-subscription-key": KEY, "Content-Type": "application/json"})
    t = time.time()
    try:
        out = json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code}: {e.read().decode()[:400]}")
    return out, time.time() - t

def probs(node):
    """Find the {option: probability} object wherever the response puts it."""
    if isinstance(node, dict):
        if node and all(isinstance(v, (int, float)) for v in node.values()) and set(node) & (set(REPLY) | set(FIT)):
            return node
        for v in node.values():
            if (p := probs(v)): return p
    if isinstance(node, list):
        for v in node:
            if (p := probs(v)): return p

def run(name, jobs):
    with ThreadPoolExecutor(4) as ex:
        results = list(ex.map(lambda j: ask(*j[0]), jobs))
    if '--raw' in sys.argv: print(json.dumps(results[0][0], ensure_ascii=False)[:900])
    right = 0; times = sorted(r[1] for r in results)
    for (args, want), (out, _) in zip(jobs, results):
        p = probs(out)
        if not p: sys.exit("Unexpected response: " + json.dumps(out)[:600])
        got = max(p, key=p.get); right += got == want
        if got != want: print(f"  miss: wanted {want}, got {got} {p[got]:.2f} | {args[0][-95:]}")
    print(f"{name}: {right}/{len(jobs)} right, median {times[len(times)//2]:.2f}s, slowest {times[-1]:.2f}s")

run("Desk replies", [((f"{ctx}\nReply: {text}", "What did the desk's reply do?", REPLY), want)
                     for ctx, items in REPLIES for text, want in items])
run("Clause fit", [((f"{c}\nFacts: {f}", "Is the insurer's decision correct under this clause?", FIT), want)
                   for c, f, want in CLAUSES])
