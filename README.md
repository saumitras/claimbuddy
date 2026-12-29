# ClaimBuddy

**An AI helper that phones the hospital and the insurer for you when a health insurance claim is stuck or rejected.**

Live: https://claimbuddy.online. Press **Open the sample claims**. No sign-in is needed.

[![Watch the ClaimBuddy product video](docs/video.png)](https://www.youtube.com/watch?v=_VGwQvkKyKI)

**[Watch the product video](https://www.youtube.com/watch?v=_VGwQvkKyKI)** (3 min 31 sec). It uses the sample claims, and the phone call in it is recreated.

## The problem

In India the patient is well, the bill is ready, and the family still cannot go home, because the insurer has not approved the claim. The hospital says "we sent it". The insurer says "we did not get it". The family spends the day carrying messages between two desks.

Or the claim is rejected with one line and a clause number, and nobody tells the family whether the insurer is right.

## What it does

**It starts before anything goes wrong.** When someone is about to be admitted, the family opens a hospital stay. ClaimBuddy asks for the health card first, because the hospital's insurance desk does. After that the family drops in prescriptions, test reports, bills and receipts as they get them. ClaimBuddy names each paper, says which of the seven main ones are still missing, points out what could cause trouble later (a name that differs from the card, a policy that had ended), and gives everything back as one PDF.

If the approval gets stuck or the claim is refused, the same claim goes on with every paper already in it. When the insurer says a paper is missing, ClaimBuddy looks for it there first.

| | Stuck at discharge | Rejected claim |
|---|---|---|
| **Listens** | Voice notes, text, photos and PDFs, in the app's chat or on WhatsApp | The rejection letter and the policy |
| **Phones** | Both desks, in their language, and saves their exact words | The insurer: which clause, which record, where to write |
| **Works out** | Who is holding it up, and how much of the insurer's three hours is left | Whether each reason holds up against the policy, with the clause quoted word for word |
| **Follows up** | Calls again when a promised time passes, if the family allowed it | Counts the days after the letter is sent |
| **Gives** | A letter that states the delay | A review letter, then the Ombudsman complaint, and practice for the hearing |

Everything lands in one case: papers, calls, promises, letters and people. The family can add relatives who may approve calls or only watch.

**Hound mode** is for an insurer that keeps saying "soon". The family turns it on, and ClaimBuddy phones the insurer until there is a result:

- It calls again minutes after each time the insurer promised, every half hour if it gave none, and every working day about a review letter.
- The caller turns firm. It opens with the promise that was broken, asks for a yes or a no, and says so when an answer is not an answer.
- Each call asks for more: who has the file, then the senior who can decide, then a complaint number.
- It stops by itself when the insurer approves, waits when the insurer is waiting for the family, and stops the moment the family says so.

**Socials** is the last step. The family sets how long the insurer gets: three hours for a discharge, seven days for a review letter, or another time. If there is still no result, a post for X and one for LinkedIn are ready:

- Code writes them from the timeline: how long it has been, how many calls, and the promise that was broken. They leave out the patient, the illness, the claim number and the names of staff.
- No post is written while a paper is missing, before the review letter is sent, or when the insurer looks right.
- The family reads, changes and posts them. ClaimBuddy opens X or LinkedIn with the text filled in. It does not post by itself yet.

Code picks the time of every call and every question. The voice agent only gets the tone, and is told never to insult or threaten. Calls stay within 8 a day per claim. Repeat calls go out only between 8 am and 8 pm, India time.

**It can all be done on WhatsApp, and nothing depends on it.** On WhatsApp a family can send papers and voice notes, say yes to calls, run Hound mode, get the letter and the public posts to copy, and say when the money came. Hearing practice is only in the app. The chat in the app gives the same answers from the same code, takes voice, text and papers, and tells you what came of the calls.

**Try the calls yourself.** Real desks are not called yet, so ClaimBuddy rings your own signed-in phone and you play the desk: first the hospital, then the insurer. It only rings after you say yes.

**Signing in** needs no password. You give your mobile number and type the code we text to it. Each person sees only their own claims and the ones shared with them. On the account page they can change their name, sign out their other devices, or delete everything.

It also says when the insurer is right. One of the four sample claims shows that.

## What we do not let the models decide

Models listen, read and speak. Code decides.

- **Times and numbers** are kept only if they are in the desk's own words.
- **A yes or no** counts only when the voice agent and Prism both agree.
- **A policy clause** is shown only if its exact text is found in the PDF.
- **The verdict and the score** come from fixed rules on dates and papers. The same case always gets the same answer.
- **Calls are limited** to 8 a day for each claim and 12 for each person, follow-ups included.
- **No call** happens without the family's yes. The caller says it is an AI in its first sentence.
- **Unclear readings** are marked and left out, and we ask.

## Sarvam services used

| Service | Used for |
|---|---|
| Voice Agents and a rented number | Phoning both desks, with holds, interruptions and language switching |
| Saaras (speech to text) | Voice notes and spoken practice answers |
| Bulbul (text to speech) | Voice replies and the insurer's questions in practice |
| Document AI | Bills, cards, letters and policies |
| Prism | Yes or no, what a person wants, what kind of reason a rejection is |
| Sarvam 105B | Names in messages, and replies in other Indian languages |

## How it fits together

```mermaid
flowchart LR
  W[WhatsApp] --> I[Read and understand]
  A[Web and phone app] --> I
  I --> T[(Case timeline)]
  T --> R{Rules in code}
  R -->|next question| V[Voice agent]
  V <-->|phone call| H[Hospital desk]
  V <-->|phone call| N[Insurer desk]
  V -->|exact words| T
  R --> C[Claim check, score, letters]
  C --> A
  R --> W
```

The timeline only grows. Every screen, score and letter is worked out from it, so each line can be traced to a paper or to something a desk said.

## How well it works

Measured on 28 December 2026, with the real models. All claims, people and companies are invented.

| Check | Result |
|---|---|
| Rejection reasons we used while building: right verdict | 22 of 22 |
| New reasons and a new policy, answers written before the first run, never tuned on | 16 of 16 |
| Rules checked without models | 278 tests pass, on 29 December |

These sets are small and we wrote them ourselves. Real rejection letters will be messier.

## What is not done

- It has phoned only two people who agreed to play the desks. It has never called a real hospital or insurer.
- Sign-in codes go through Twilio in test mode, which sends no SMS. On your own computer the page shows the code instead. A server never shows it, so sign-in there stays closed until you add your live Twilio details and set `SMS_MODE=live`. It then works for every Indian mobile number.
- Each SMS costs money, so at most 300 codes go out in a day (`SMS_A_DAY`), 6 for one number.
- WhatsApp runs on Meta's test number, which reaches only phones we have added. The chat in the app has no such limit.
- The rules are in our words, from the [IRDAI master circular on health insurance of 29 May 2024](https://taxguru.in/corporate-law/master-circular-irdai-insurance-productsregulations-2024health-insurance.html). It is not legal advice.
- Reasons such as cosmetic treatment, late notice or "not medically necessary" need a person. The app says so instead of guessing.

## Run it

A person who signed in gets calls only on the number they signed in with, after they say yes. The team sign-in rings the numbers in `TEST_PHONE_NUMBERS`.

```bash
cp .env.example .env                              # then fill it in
docker compose -f compose.dev.yml up -d --wait    # local database
pnpm install && pnpm dev                          # http://localhost:3220
```

| Command | What it does |
|---|---|
| `pnpm test` | Checks times, facts, the claim rules, letters and the next question |
| `pnpm test:live` | Checks invented claims and policies with the real models |
| `python3 scripts/app_test.py` | Walks a rejected claim and the access rules through the local app |
| `python3 scripts/simulate_desks.py` | Plays both desks against the local app, with no phone calls |
| `python3 scripts/yes_no_test.py` | Measures how well Prism separates yes, no and no answer |
| `python3 scripts/whatsapp_test.py` | Plays seven families on WhatsApp against the local app. Reading is real, but no message or call goes out |
| `python3 scripts/chat_test.py` | One person does everything in the app, without WhatsApp. No SMS or call goes out |
| `python3 scripts/many_users_test.py <address> <database> 60` | 60 new people at once, on a production build with its own empty database. No SMS or call goes out |

For the walkthroughs, start the app with `WHATSAPP_GRAPH_BASE=http://127.0.0.1:3299`, `SARVAM_APPS_BASE=http://127.0.0.1:3298` and `SARVAM_VOICE_API_KEY=off`. Then nothing reaches a real phone.

## How WhatsApp works

1. Meta posts each message to `/api/whatsapp`. We check its signature, save it once by its id, and answer straight away.
2. A worker takes a person's new messages together, so three photos sent at once get one reply.
3. Nothing is downloaded or read until the person says yes to our first message.
4. Saaras turns voice into text and Document AI reads papers. Prism says what the person wants. Sarvam 105B picks out names.
5. Code decides what happens and writes the reply from fixed English and Hindi sentences. 105B writes the other languages, and we check that every number survived and that the meaning is the same.
6. When the calls end, the worker sends the family the result, if they wrote in the last 24 hours.

A paper with another claim number or patient gets its own case. Identity cards are not kept, and Aadhaar numbers are hidden. Values read with less than 90% confidence are shown as "please check" and never change the case.

## How a desk call works

1. The family approves the call. The app rings the desk through Sarvam Voice Agents.
2. After each reply the agent sends the desk's words to `/api/agent/answer`.
3. Prism judges the reply, code works out the times, and the facts are added to the case.
4. Code picks the next question, using the other desk's answers too, and sends it back to the agent.

The agent's own settings are in [agents/desk.md](agents/desk.md).
