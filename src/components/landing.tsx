"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, CircleCheck, Globe, MessageCircle, Phone, Megaphone, Mic, PhoneCall, Play, Plus, ScanText, Square, TriangleAlert } from "lucide-react";
import { ENGLISH, errorIn, LANGUAGES, savedLanguage, saveLanguage, textIn, voiceIn, type Lang, type Text } from "@/lib/landing/languages";
import shot1 from "@/lib/landing/shots/1.webp";
import shot2 from "@/lib/landing/shots/2.webp";
import shot3 from "@/lib/landing/shots/3.webp";
import shot4 from "@/lib/landing/shots/4.webp";
import poster from "@/lib/landing/shots/video.webp";
import { LoginBox } from "./login-box";
import { post } from "./post";
import { Brand } from "./shell";
import { Pill } from "./ui";

const WIDE = "mx-auto max-w-[76rem] px-5 sm:px-8 lg:px-12";
const Head = ({ title, about }: { title: string; about?: string }) => <div className="max-w-2xl"><h2>{title}</h2>{about && <p className="mt-3 text-xl text-soft">{about}</p>}</div>;

const MINE = "ml-auto w-fit max-w-[92%] rounded-xl rounded-tr-sm bg-action-wash px-4 py-2.5", THEIRS = "w-fit max-w-[92%] rounded-xl rounded-tl-sm bg-wash px-4 py-2.5";

/** What lib/case/social.ts writes for a sample claim that has waited four hours. */
const POSTS = [
  { on: "X", text: "Our family member is ready to leave hospital, but Bharat Health Insurance has had the discharge request for 4 hours and has not decided. The rule is 3 hours. They said 2:00 pm. That passed. Please give us a yes or no. #HealthInsurance" },
  { on: "LinkedIn", text: "Our family member is ready to go home, and we are still waiting in the hospital.\n\nBharat Health Insurance received the discharge request at 12:00 pm. More than 4 hours later, there is no decision.\n\nWe were told to expect an answer by 2:00 pm. It did not come.\n\nBharat Health Insurance, please give us a clear yes or no." },
];

/** The front page: what ClaimBuddy does, in the reader's language, and the way in. */
export function Landing() {
  const [lang, setLang] = useState<Lang>("en"), [t, setT] = useState<Text>(ENGLISH);
  const [error, setError] = useState(""), [busy, setBusy] = useState(""), [deleted, setDeleted] = useState(false);
  const wanted = useRef<Lang>("en");

  async function read(next: Lang) {
    wanted.current = next;
    const text = await textIn(next).catch(() => null);
    if (text && wanted.current === next) { setT(text); setLang(next); }
  }
  function choose(next: Lang) { saveLanguage(next); void read(next); }
  useEffect(() => {
    setDeleted(new URLSearchParams(window.location.search).has("deleted"));
    void read(savedLanguage()).finally(() => requestAnimationFrame(() => document.documentElement.removeAttribute("data-wait")));
  }, []);
  const tag = LANGUAGES.find((l) => l.code === lang)!.tag;
  useEffect(() => { document.documentElement.lang = tag; }, [tag]);

  async function enter(what: string, url: string, body: unknown) {
    setBusy(what); setError("");
    const r = await post(url, body);
    if (r.ok) return window.location.assign("/");
    setError(r.error); setBusy("");
  }
  const openSample = (look: string) => <button className={look} disabled={!!busy} onClick={() => enter("sample", "/api/session/sample", {})}>{busy === "sample" ? t.opening : t.openSample} <ArrowRight aria-hidden /></button>;
  const problem = error && <p role="alert" className="mt-3 text-alert">{errorIn(t, error)}</p>;

  return (
    <div lang={tag} data-indic={lang === "en" || lang === "hinglish" ? undefined : ""}>
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
        <div className={`${WIDE} flex h-16 items-center gap-3 lg:gap-7`}>
          <a href="#top"><Brand /></a>
          <nav className="ml-auto hidden items-center gap-6 xl:flex">{([["how", t.navHow], ["hound", t.navHound], ["whatsapp", "WhatsApp"], ["languages", t.navLanguages], ["questions", t.navQuestions]] as const).map(([id, name]) => <a key={id} href={`#${id}`} className="whitespace-nowrap text-soft hover:text-ink">{name}</a>)}</nav>
          <div className="relative ml-auto xl:ml-0">
            <Globe size={16} strokeWidth={1.7} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft" />
            <select aria-label={t.language} value={lang} onChange={(e) => choose(e.target.value as Lang)} className="field own-names !w-auto max-w-[9.5rem] !pl-9 font-semibold">{LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.tag}>{l.name}</option>)}</select>
          </div>
          <a href="#start" className="btn max-sm:!hidden">{t.signIn}</a>
        </div>
      </header>

      <main id="top">
        {deleted && <div className={`${WIDE} pt-5`}><p role="status" className="rounded-lg bg-good-wash px-3 py-2.5 text-good">{t.deleted}</p></div>}
        <section className={`${WIDE} grid gap-x-14 gap-y-10 pb-16 pt-10 lg:grid-cols-[1.12fr_1fr] lg:items-center lg:pb-20 lg:pt-16`}>
          <div>
            <h1>{t.heroOne} <span className="block text-action">{t.heroTwo}</span></h1>
            <p className="mt-5 max-w-xl text-xl leading-relaxed text-soft">{t.heroAbout}</p>
            <div className="mt-7 flex flex-wrap gap-3">{openSample("btn !min-h-11 !px-5")}<a href="#start" className="btn-quiet !min-h-11 !px-5">{t.signIn}</a></div>
            <p className="mt-3 text-sm text-soft">{t.noSignIn}</p>
            {problem}
          </div>
          <Film t={t} />
        </section>

        <section className="border-y border-line bg-wash py-16 lg:py-20">
          <div className={WIDE}>
            <Head title={t.offTitle} about={t.offAbout} />
            <div className="mt-8 grid gap-6 lg:grid-cols-[1.55fr_1fr] lg:items-start">
            <div className="card overflow-hidden">
              <div aria-hidden className="hidden grid-cols-[1fr_1.35fr] gap-8 border-b border-line px-6 py-3 text-sm sm:grid"><span className="text-soft">{t.youWould}</span><span className="font-semibold text-action">{t.weDo}</span></div>
              <ul className="divide-y divide-line">
                {([[t.off1, t.on1], [t.off2, t.on2], [t.off3, t.on3], [t.off4, t.on4], [t.off5, t.on5]] as const).map(([off, on]) => (
                  <li key={off} className="grid gap-x-8 gap-y-1.5 px-5 py-4 sm:grid-cols-[1fr_1.35fr] sm:px-6">
                    <p className="text-soft">{off}</p><p className="flex gap-2.5"><Check size={17} aria-hidden className="mt-0.5 shrink-0 text-action" />{on}</p>
                  </li>
                ))}
              </ul>
            </div>
            <Feed t={t} />
            </div>
          </div>
        </section>

        <section id="how" className={`${WIDE} py-16 lg:py-24`}>
          <Head title={t.howTitle} about={t.howAbout} />
          <div className="mt-10 grid gap-x-14 gap-y-10 lg:grid-cols-[1.1fr_1fr]">
            <ol className="divide-y divide-line border-y border-line lg:grid">
              {([[t.step1, t.step1Note, "Saaras v4"], [t.step2, t.step2Note, "Document AI"], [t.step3, t.step3Note, "Voice Agents"], [t.step4, t.step4Note, "Prism"], [t.step5, t.step5Note, "Sarvam 105B, Bulbul v4 Flash"]] as const).map(([name, note, by]) => (
                <li key={by} className="py-4"><div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="text-xl font-semibold">{name}</h3><span lang="en" className="text-sm font-semibold text-action">{by}</span></div><p className="mt-1 text-soft">{note}</p></li>
              ))}
            </ol>
            <div className="grid content-start gap-4">
              <Call desk={t.hospital} tone="hospital" ask={t.askHospital} say={t.sayHospital} />
              <Call desk={t.insurer} tone="insurer" ask={t.askInsurer} say={t.sayInsurer} />
              <div className="flex gap-3 rounded-xl bg-turn-wash px-5 py-4"><TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-turn" /><div><p className="font-semibold text-turn-ink">{t.disagree}</p><p className="mt-0.5">{t.disagreeNote}</p></div></div>
            </div>
          </div>
        </section>

        <section id="hound" className="border-y border-line bg-wash py-16 lg:py-20">
          <div className={WIDE}>
            <Head title={t.houndTitle} about={t.houndAbout} />
            <ol className="mt-9 grid gap-4 lg:grid-cols-3">
              {([[t.call1, t.call1Ask, t.call1Say, t.call1Note], [t.call2, t.call2Ask, t.call2Say, t.call2Note], [t.call3, t.call3Ask, t.call3Say, t.call3Note]] as const).map(([name, ask, say, note], i) => (
                <li key={i} className="card flex flex-col p-5 sm:p-6">
                  <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><PhoneCall size={16} aria-hidden className="text-action" />{name}</h3><span aria-hidden className="flex items-end gap-1">{[0, 1, 2].map((n) => <span key={n} className="w-1.5 rounded-sm" style={{ height: 6 + n * 5, background: n <= i ? "var(--color-action)" : "var(--color-line)" }} />)}</span></div>
                  <p className="mt-4 text-xl font-semibold">{ask}</p><p className="mt-2 text-soft">{say}</p>
                  <p className="mt-auto pt-5 text-sm font-semibold text-action">{note}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="posts" className={`${WIDE} py-16 lg:py-24`}>
          <Head title={t.postTitle} about={t.postNote} />
          <div className="mt-9 grid gap-5 lg:grid-cols-2 lg:items-start">{POSTS.map(({ on, text }) => (
            <figure key={on} className="card p-5 sm:p-6">
              <figcaption lang="en" className="flex items-center gap-2 font-semibold"><Megaphone size={16} aria-hidden className="text-action" />{on}</figcaption>
              <p lang="en" className="mt-4 whitespace-pre-line">{text}</p>
            </figure>
          ))}</div>
          <ul className="mt-6 grid gap-x-8 gap-y-3 lg:grid-cols-2">{[t.postWhen, t.postSafe].map((x) => <li key={x} className="flex gap-2.5"><Check size={17} aria-hidden className="mt-0.5 shrink-0 text-action" />{x}</li>)}</ul>
        </section>

        <section className="border-y border-line bg-wash py-16 lg:py-20"><div className={`${WIDE} grid gap-x-14 gap-y-9 lg:grid-cols-[1fr_1.15fr] lg:items-center`}>
          <Head title={t.rejectTitle} about={t.rejectAbout} />
          <div className="card lift p-5 sm:p-7">
            <p className="text-sm text-soft">{t.insurerWrote}</p><p className="mt-1 text-xl font-semibold">{t.insurerWroteNote}</p>
            <div className="mt-5 border-l-2 border-action-mid pl-4"><p className="text-sm text-soft">{t.policySays}</p><p className="mt-1">{t.policySaysNote}</p></div>
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-4"><Pill tone="good" icon={<CircleCheck size={15} aria-hidden />}>{t.strong}</Pill><p>{t.strongNote}</p></div>
          </div>
        </div></section>

        <section id="whatsapp" className={`${WIDE} grid gap-x-14 gap-y-9 py-16 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:py-24`}>
          <div>
            <Head title={t.waTitle} about={t.waAbout} />
            <ul className="mt-6 grid gap-3">{[t.wa1, t.wa2, t.wa3].map((x) => <li key={x} className="flex gap-2.5"><Check size={17} aria-hidden className="mt-0.5 shrink-0 text-action" />{x}</li>)}</ul>
            <p className="mt-6 text-sm text-soft">{t.waNote}</p>
          </div>
          <div className="card lift overflow-hidden">
            <p lang="en" className="flex items-center gap-2 border-b border-line px-5 py-4 font-semibold sm:px-6"><MessageCircle size={17} aria-hidden className="text-action" />WhatsApp</p>
            <div className="grid gap-3 p-5 sm:p-6">
              <p className={`${MINE} flex gap-2.5`}><Mic size={17} aria-hidden className="mt-0.5 shrink-0 text-action" /><span>{t.step1Note}</span></p>
              <p className={THEIRS}>{t.waAsk}</p>
              <p className={MINE}>{t.waYes}</p>
              <p className={THEIRS}>{t.voiceLine}</p>
            </div>
          </div>
        </section>

        <section id="languages" className="border-y border-line bg-wash py-16 lg:py-20">
          <div className={`${WIDE} grid gap-x-14 gap-y-9 lg:grid-cols-[1fr_1.15fr] lg:items-center`}>
            <Head title={t.langTitle} about={t.langAbout} />
            <div>
              <p className="text-soft">{t.langPick}</p>
              <div className="own-names mt-3 flex flex-wrap gap-2">{LANGUAGES.map((l) => <button key={l.code} type="button" lang={l.tag} title={l.english} aria-pressed={lang === l.code} onClick={() => choose(l.code)} className={`min-h-11 rounded-lg border px-3.5 font-semibold transition-colors lg:min-h-10 ${lang === l.code ? "border-action bg-action text-on-action" : "border-line bg-card hover:border-action-mid"}`}>{l.name}</button>)}</div>
              <Voice key={lang} t={t} lang={lang} />
            </div>
          </div>
        </section>

        <section className={`${WIDE} py-16 lg:py-24`}>
          <Head title={t.insideTitle} about={t.insideAbout} />
          <div className="mt-9 grid gap-x-8 gap-y-9 md:grid-cols-2">
            {([[shot1, t.shot1], [shot2, t.shot2], [shot3, t.shot3], [shot4, t.shot4]] as const).map(([shot, name]) => <figure key={shot.src}><img src={shot.src} width={shot.width} height={shot.height} loading="lazy" alt="" className="lift h-auto w-full rounded-xl border border-line" /><figcaption className="mt-3 font-semibold">{name}</figcaption></figure>)}
          </div>
        </section>

        <section className="border-y border-line bg-wash py-16 lg:py-20">
          <div className={WIDE}>
            <Head title={t.safeTitle} />
            <dl className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">{([[t.safe1, t.safe1Note], [t.safe2, t.safe2Note], [t.safe3, t.safe3Note], [t.safe4, t.safe4Note]] as const).map(([name, note]) => <div key={name} className="border-t-2 border-action pt-4"><dt className="text-xl font-semibold">{name}</dt><dd className="mt-1 text-soft">{note}</dd></div>)}</dl>
          </div>
        </section>

        <section id="start" className={`${WIDE} py-16 lg:py-24`}>
          <Head title={t.startTitle} about={t.startAbout} />
          <div className="mt-9 grid gap-5 lg:grid-cols-2 lg:items-start">
            <div className="card p-6 sm:p-7"><h3 className="text-2xl font-bold">{t.ownTitle}</h3><p className="mt-1 text-soft">{t.ownAbout}</p><LoginBox t={t} /></div>
            <div className="card p-6 sm:p-7">
              <h3 className="text-2xl font-bold">{t.openSample}</h3><p className="mt-1 text-soft">{t.noSignIn}</p>
              <div className="mt-4">{openSample("btn-quiet w-full")}</div>
              <details className="mt-5 border-t border-line pt-3"><summary className="flex min-h-11 items-center text-soft hover:text-ink lg:min-h-9">{t.team}</summary>
                <form className="mt-2" onSubmit={(e) => { e.preventDefault(); void enter("team", "/api/session", { passcode: new FormData(e.currentTarget).get("passcode") }); }}>
                  <label className="font-semibold" htmlFor="passcode">{t.passcode}</label>
                  <div className="mt-2 flex gap-2"><input id="passcode" name="passcode" type="password" autoComplete="current-password" required className="field" /><button className="btn-quiet" disabled={!!busy}>{busy === "team" ? t.opening : t.signIn}</button></div>
                </form>
              </details>
              {problem}
            </div>
          </div>
        </section>

        <section id="questions" className="border-t border-line bg-wash py-16 lg:py-20">
          <div className={`${WIDE} grid gap-x-14 gap-y-7 lg:grid-cols-[1fr_1.9fr]`}>
            <Head title={t.questionsTitle} />
            <div className="divide-y divide-line border-y border-line">
              {([[t.q1, t.a1], [t.q2, t.a2], [t.q3, t.a3], [t.q4, t.a4], [t.q5, t.a5]] as const).map(([q, a], i) => <details key={i} open={i === 0} className="group py-1"><summary className="flex min-h-12 list-none items-center justify-between gap-4 text-xl font-semibold [&::-webkit-details-marker]:hidden">{q}<Plus size={18} aria-hidden className="shrink-0 text-soft transition-transform group-open:rotate-45" /></summary><p className="max-w-prose pb-4 text-soft">{a}</p></details>)}
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-line"><div className={`${WIDE} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-7 text-sm text-soft`}><p lang="en"><b className="text-ink">ClaimBuddy</b>, powered by Sarvam AI</p><p>{t.footer}</p></div></footer>
    </div>
  );
}

const VIDEO = "_VGwQvkKyKI";
/** The product video. Our own picture is shown first, and nothing is asked of YouTube until it is played. */
function Film({ t }: { t: Text }) {
  const [on, setOn] = useState(false);
  return (
    <div className="card lift relative aspect-video overflow-hidden">
      {on ? <iframe className="absolute inset-0 size-full" src={`https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0`} title={t.watch} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        : <a href={`https://www.youtube.com/watch?v=${VIDEO}`} onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); setOn(true); } }} className="group absolute inset-0 block">
          <img src={poster.src} width={poster.width} height={poster.height} alt="" className="size-full object-cover" />
          <span className="absolute inset-x-0 bottom-0 flex justify-center pb-[6%]"><span className="btn !min-h-11 !px-5 shadow-lift group-hover:bg-action-dark"><Play aria-hidden fill="currentColor" />{t.watch}<span className="tabular-nums opacity-80">3:31</span></span></span>
        </a>}
    </div>
  );
}

/** One day's work on a sample claim. The family's part is the last line. */
function Feed({ t }: { t: Text }) {
  const rows = [["2:55", ScanText, t.feedRead, t.feedReadNote], ["3:02", Phone, t.feedHospital, t.feedHospitalNote], ["3:04", Phone, t.feedInsurer, t.feedInsurerNote], ["3:19", Check, t.feedAgain, t.feedAgainNote], ["3:30", MessageCircle, t.feedPush, t.feedPushNote]] as const;
  return (
    <div className="card lift overflow-hidden">
      <p className="border-b border-line px-5 py-4 font-semibold sm:px-6">{t.handled}</p>
      <ol className="rise px-5 py-2 sm:px-6">
        {rows.map(([at, Icon, name, note], i) => (
          <li key={at} className="grid grid-cols-[2rem_1fr_auto] gap-x-3 py-2.5" style={{ animationDelay: `${0.15 + i * 0.18}s` }}>
            <span className="grid size-8 place-items-center rounded-lg bg-action-wash text-action"><Icon size={16} strokeWidth={1.8} aria-hidden /></span>
            <span><span className="block font-semibold">{name}</span><span className="block text-soft">{note}</span></span>
            <span className="text-sm tabular-nums text-soft">{at}</span>
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-3 border-t border-line bg-good-wash px-5 py-4 sm:px-6"><CircleCheck size={20} aria-hidden className="shrink-0 text-good" /><p><span className="block text-sm text-good">{t.needed}</span><span className="font-semibold">{t.neededNote}</span></p></div>
    </div>
  );
}

const Call = ({ desk, tone, ask, say }: { desk: string; tone: "hospital" | "insurer"; ask: string; say: string }) => (
  <div className="card p-5">
    <Pill tone={tone} icon={<Phone size={13} aria-hidden />}>{desk}</Pill>
    <p className="mt-3 max-w-[92%] rounded-xl rounded-tl-sm bg-wash px-4 py-2.5"><b lang="en" className="block text-sm text-action">ClaimBuddy</b>{ask}</p>
    <p className="ml-auto mt-2 w-fit max-w-[92%] rounded-xl rounded-tr-sm bg-action-wash px-4 py-2.5">{say}</p>
  </div>
);

/** What the family hears when the calls are done. Nothing is fetched until it is played. */
function Voice({ t, lang }: { t: Text; lang: Lang }) {
  const [on, setOn] = useState(false), sound = useRef<HTMLAudioElement>(null);
  useEffect(() => () => sound.current?.pause(), []);
  function toggle() {
    if (on) return sound.current?.pause();
    if (!sound.current) { const a = new Audio(voiceIn(lang)); a.onplaying = () => setOn(true); a.onpause = a.onended = a.onerror = () => { setOn(false); a.currentTime = 0; }; sound.current = a; }
    sound.current.play().catch(() => setOn(false));
  }
  return (
    <div className="card mt-5 p-5">
      <p className="text-xl leading-relaxed">“{t.voiceLine}”</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2"><button type="button" onClick={toggle} className="btn">{on ? <Square aria-hidden fill="currentColor" /> : <Play aria-hidden fill="currentColor" />}{on ? t.stop : t.hear}</button><span lang="en" className="text-sm text-soft">Bulbul v4 Flash</span></div>
    </div>
  );
}
