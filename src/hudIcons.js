// Inline SVG art for the HUD: chunky, outlined, glossy toy-like icons.
const O = 'stroke="#15131c" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"'

export const ICONS = {
  trophy: `<svg viewBox="0 0 100 100"><defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff36a"/><stop offset=".55" stop-color="#ffc400"/><stop offset="1" stop-color="#ff9100"/></linearGradient></defs>
    <path d="M24 18h52v14c0 18-10 30-26 32-16-2-26-14-26-32z" fill="url(#tg)" ${O}/>
    <path d="M24 26H10c0 14 8 22 18 22M76 26h14c0 14-8 22-18 22" fill="none" ${O}/>
    <path d="M42 62h16v12H42z" fill="#ffb300" ${O}/><path d="M30 74h40l4 12H26z" fill="#3a8cff" ${O}/>
    <path d="M34 26c0 10 4 18 10 22" stroke="#fffbd0" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  rebirth: `<svg viewBox="0 0 100 100"><circle cx="50" cy="52" r="38" fill="#fff" ${O}/>
    <path d="M14 46a36 36 0 0 1 68-12l-12 8 24 6-2-26-8 8A46 46 0 0 0 14 46z" fill="#ff3b55" ${O}/>
    <path d="M86 58a36 36 0 0 1-68 12l12-8-24-6 2 26 8-8a46 46 0 0 0 70-16z" fill="#ff3b55" ${O}/>
    <circle cx="50" cy="52" r="9" fill="#ffd21c" ${O}/></svg>`,
  shop: `<svg viewBox="0 0 100 100"><path d="M14 38h72l-8 46H22z" fill="#ff3b55" ${O}/>
    <path d="M30 38c0-26 40-26 40 0" fill="none" ${O}/><path d="M22 52h56M26 68h48" stroke="#c4002a" stroke-width="5"/>
    <path d="M24 44l4 30" stroke="#ff8ea0" stroke-width="5" stroke-linecap="round"/></svg>`,
  inventory: `<svg viewBox="0 0 100 100"><path d="M24 34c0-12 10-20 26-20s26 8 26 20v50H24z" fill="#ff5232" ${O}/>
    <path d="M36 20c0-10 28-10 28 0" fill="none" ${O}/><path d="M32 56h36v22H32z" fill="#d83418" ${O}/>
    <path d="M44 56v8h12v-8" fill="none" ${O}/><path d="M30 38c2-8 8-12 16-12" stroke="#ffb09a" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  gift: `<svg viewBox="0 0 100 100"><path d="M16 40h68v16H16z" fill="#ff9d1f" ${O}/><path d="M22 56h56v32H22z" fill="#ffb21c" ${O}/>
    <path d="M44 40h12v48H44z" fill="#3ee04a" ${O}/><path d="M50 40c-6-14-26-22-26-10s20 10 26 10c6 0 26 2 26-10s-20-4-26 10z" fill="#3ee04a" ${O}/>
    <path d="M26 46h14" stroke="#ffe8a8" stroke-width="5" stroke-linecap="round"/></svg>`,
  bigGift: `<svg viewBox="0 0 100 100"><path d="M18 36l32-12 32 12-32 12z" fill="#3ee04a" ${O}/><path d="M18 36v38l32 14V48z" fill="#ffa21c" ${O}/>
    <path d="M82 36v38L50 88V48z" fill="#ff8a00" ${O}/><path d="M34 30l32 12v40l-8 3V45L26 33z" fill="#2fc040" ${O}/>
    <path d="M50 24c-4-16-22-22-24-12s16 12 24 12c8 0 26-2 24-12s-20-4-24 12z" fill="#ffd21c" ${O}/></svg>`,
  calendar: `<svg viewBox="0 0 100 100"><rect x="14" y="20" width="72" height="66" rx="10" fill="#fff" ${O}/><path d="M14 30a10 10 0 0 1 10-10h52a10 10 0 0 1 10 10v12H14z" fill="#ff3b55" ${O}/>
    <path d="M32 12v16M68 12v16" ${O}/><text x="50" y="76" text-anchor="middle" font-family="Fredoka, Arial" font-weight="700" font-size="30" fill="#15131c">31</text></svg>`,
  gear: `<svg viewBox="0 0 100 100"><path d="M43 10h14l3 12 10 5 11-6 10 10-6 11 5 10 12 3v14l-12 3-5 10 6 11-10 10-11-6-10 5-3 12H43l-3-12-10-5-11 6-10-10 6-11-5-10-12-3V43l12-3 5-10-6-11 10-10 11 6 10-5z" fill="#3aa8ff" ${O}/><circle cx="50" cy="50" r="14" fill="#e8f4ff" ${O}/></svg>`,
  friends: `<svg viewBox="0 0 100 100"><circle cx="36" cy="46" r="24" fill="#ffb84a" ${O}/><circle cx="66" cy="54" r="24" fill="#ffd27a" ${O}/>
    <circle cx="58" cy="50" r="3.5" fill="#15131c"/><circle cx="74" cy="50" r="3.5" fill="#15131c"/><path d="M60 62q6 6 12 0" stroke="#15131c" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="28" cy="42" r="3.5" fill="#15131c"/><circle cx="42" cy="42" r="3.5" fill="#15131c"/></svg>`,
  star: `<svg viewBox="0 0 100 100"><path d="M50 8l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z" fill="#ffd21c" ${O}/></svg>`,
}
