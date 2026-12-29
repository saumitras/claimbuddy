"""What does a family member want, and which names did they say? Prism picks the intent, Sarvam 105B copies the names. All messages are invented."""
import json, statistics, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
ENV = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
H = {'api-subscription-key': ENV['SARVAM_API_KEY'], 'Authorization': 'Bearer ' + ENV['SARVAM_API_KEY'], 'Content-Type': 'application/json'}
OFFER = 'Shall I call the hospital and the insurer now?'
WANT = {
    'tell': 'They describe a problem, give a detail such as a name or number, or ask what to do about their problem.',
    'status': 'They ask for news about their claim, the approval or our calls.',
    'approve_calls': 'They clearly tell us to go ahead and phone the hospital or the insurer.',
    'decline': 'They tell us not to phone, or to wait.',
    'delete_papers': 'They ask us to delete or remove their papers, photos, messages or data.',
    'small_talk': 'Only a greeting, thanks or an acknowledgement, with nothing to act on.',
}
PROBLEM = {
    'stuck_at_discharge': 'The patient is still in hospital or ready to leave, and is waiting for the insurance approval.',
    'claim_rejected': 'The insurer has refused, rejected or cut the claim.',
    'not_said': 'The message does not say what the problem is.',
}
# (last thing we said, message, want, problem, names)
N = {}
CASES = [
    ('', 'नमस्ते, मेरे पापा रमेश कुमार City Care Hospital में हैं। Doctor ने सुबह छुट्टी दे दी, लेकिन insurance का approval दोपहर से अटका हुआ है। भारत Health Insurance है, क्या करूँ?', 'tell', 'stuck_at_discharge', {'patient_name': 'Ramesh Kumar', 'hospital_name': 'City Care Hospital', 'insurer_name': 'Bharat Health Insurance'}),
    ('', 'mummy ka claim reject ho gaya, unhone bola pehle se bimari thi', 'tell', 'claim_rejected', N),
    ('', 'My wife Anita Desai is at Sunrise Hospital, discharge stuck since 2 pm, insurer is Suraksha General', 'tell', 'stuck_at_discharge', {'patient_name': 'Anita Desai', 'hospital_name': 'Sunrise Hospital', 'insurer_name': 'Suraksha General'}),
    ('', 'insurance wale paisa nahi de rahe, bol rahe hain waiting period hai', 'tell', 'claim_rejected', N),
    ('', 'அப்பா மருத்துவமனையில் இருக்கிறார், insurance approval இன்னும் வரவில்லை', 'tell', 'stuck_at_discharge', N),
    ('', 'hello', 'small_talk', 'not_said', N), ('', 'नमस्ते', 'small_talk', 'not_said', N),
    ('Which hospital is it?', 'hospital ka naam Sanjeevani hai', 'tell', 'not_said', {'hospital_name': 'Sanjeevani'}),
    ('Which insurance company is it?', 'Bharat Health', 'tell', 'not_said', {'insurer_name': 'Bharat Health'}),
    ("What is the patient's name?", 'सुनीता देवी', 'tell', 'not_said', {'patient_name': 'Sunita Devi'}),
    ('Which hospital is it?', 'pata nahi', 'tell', 'not_said', N),
    (OFFER, 'haan call kar do', 'approve_calls', 'not_said', N), (OFFER, 'हाँ', 'approve_calls', 'not_said', N), (OFFER, 'yes please', 'approve_calls', 'not_said', N),
    (OFFER, 'दोनों को फोन लगा दीजिए', 'approve_calls', 'not_said', N), (OFFER, 'ok', 'approve_calls', 'not_said', N),
    (OFFER, 'abhi nahi, pehle bhai se pooch lun', 'decline', 'not_said', N), (OFFER, 'no wait', 'decline', 'not_said', N), (OFFER, 'रुकिए अभी मत कीजिए', 'decline', 'not_said', N),
    (OFFER, 'kya puchoge unse?', 'tell', 'not_said', N),
    ('', 'approval aaya kya?', 'status', 'not_said', N), ('', 'क्या हुआ, हॉस्पिटल ने क्या बोला?', 'status', 'not_said', N), ('', 'any update?', 'status', 'not_said', N),
    ('', 'mere saare papers delete kar do', 'delete_papers', 'not_said', N), ('', 'please remove my photos', 'delete_papers', 'not_said', N), ('', 'मेरा डेटा हटा दो', 'delete_papers', 'not_said', N),
    ('', 'thank you so much', 'small_talk', 'not_said', N), ('', 'claim number BHI/CL/26/558120 hai', 'tell', 'not_said', {'claim_number': 'BHI/CL/26/558120'}),
]
S = {'type': ['string', 'null']}
KEYS = ['patient_name', 'hospital_name', 'insurer_name', 'claim_number']
SYS = '''You copy names out of a WhatsApp message from a family in India about a health insurance claim. Write names in English letters. Use null for anything the message does not name. "Papa", "mummy", "wife" are not names. Never guess. An insurer is an insurance company, not a hospital. Use our last message only to know what a short reply refers to.'''


def post(url, b): return json.load(urllib.request.urlopen(urllib.request.Request(url, json.dumps(b).encode(), H), timeout=30))
def state(last, msg): return (f'We are ClaimBuddy, a helper for health insurance claims.\nOur last message: {last}\n' if last else 'We are ClaimBuddy, a helper for health insurance claims.\n') + f'Their message: {msg}'


def one(c):
    last, msg, want, problem, names = c
    t = time.time()
    a = post('https://api.sarvam.ai/v2/systemone', {'model': 'sarvam-prism', 'state': state(last, msg), 'questions': {
        'want': {'type': 'choice', 'instructions': 'What does their message do?', 'criteria': WANT},
        'problem': {'type': 'choice', 'instructions': 'Which problem does their message describe?', 'criteria': PROBLEM}}})['answers']
    tp = time.time() - t; t = time.time()
    for _ in range(2):  # the model sometimes writes broken JSON
      r = post('https://api.sarvam.ai/v2/chat/completions', {'model': 'sarvam-105b', 'reasoning_effort': 'none', 'max_tokens': 400, 'temperature': 0,
        'messages': [{'role': 'system', 'content': SYS}, {'role': 'user', 'content': state(last, msg)}],
        'response_format': {'type': 'json_schema', 'json_schema': {'name': 'names', 'strict': True, 'schema': {'type': 'object', 'additionalProperties': False, 'properties': {k: S for k in KEYS}, 'required': KEYS}}}})
      try: got = {k: v for k, v in json.loads(r['choices'][0]['message']['content']).items() if v}; break
      except ValueError: got = {'broken': repr(r['choices'][0]['message']['content'])[-120:]}
    return a['want'], a['problem'], got, tp, time.time() - t


out = list(ThreadPoolExecutor(6).map(one, CASES)); w = p = n = 0
for (last, msg, want, problem, names), (a, b, got, *_ ) in zip(CASES, out):
    ok = (a['choice'] == want, b['choice'] == problem, {k: v.lower() for k, v in got.items()} == {k: v.lower() for k, v in names.items()})
    w += ok[0]; p += ok[1]; n += ok[2]
    print(('ok   ' if all(ok) else 'MISS ') + f'"{msg[:48]}" {a["choice"]} {a["confidence"]:.2f}{"" if ok[0] else f" (wanted {want})"} | {b["choice"]} {b["confidence"]:.2f}{"" if ok[1] else f" (wanted {problem})"}' + ('' if ok[2] else f' | names {got}'))
print(f'of {len(CASES)}: want {w}, problem {p}, names {n}. Median Prism {statistics.median(o[3] for o in out):.2f}s, names {statistics.median(o[4] for o in out):.2f}s')
