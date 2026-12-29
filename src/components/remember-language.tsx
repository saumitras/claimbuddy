"use client";
import { STORE } from "@/lib/landing/languages";

/** Runs before the first paint. If another language was chosen earlier, the page waits for it, so English does not flash first. */
const SCRIPT = `try{var l=localStorage.getItem("${STORE}");if(l&&l!=="en"){var d=document.documentElement;d.setAttribute("data-wait","");setTimeout(function(){d.removeAttribute("data-wait")},2500)}}catch(e){}`;
export const RememberLanguage = () => <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
