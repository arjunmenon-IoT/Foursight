// Shared by <Hold> (app/components/ds/Hold.tsx) and the root layout. Kept out of the client
// component so the layout gets the script as a string.

import { ACCOUNT_KEY } from "./local-account";

export const HOLD_KEY = "fs-hold:v1";

/**
 * Inline in <head>: for each block saved at this window width, sets --hold-<id> (its height)
 * and data-hold-<id> (so a block that may be absent can take no room when nothing is saved).
 * Also sets data-fresh when there's no practice account yet, so a first visit shows the empty
 * state from the first paint (.has-account and .no-account in globals.css).
 */
export const HOLD_SCRIPT = `try{if(!localStorage.getItem("${ACCOUNT_KEY}"))document.documentElement.setAttribute("data-fresh","");var m=JSON.parse(localStorage.getItem("${HOLD_KEY}")||"{}"),w=innerWidth,s=document.documentElement.style;for(var k in m){var e=m[k];if(e&&e.w===w&&e.h>=0){s.setProperty("--hold-"+k,e.h+"px");document.documentElement.setAttribute("data-hold-"+k,"")}}}catch(e){}`;
