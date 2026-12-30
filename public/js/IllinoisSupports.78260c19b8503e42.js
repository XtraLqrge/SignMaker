/* Illinois overhead sign structures (IDOT and the Illinois Tollway), drawn
 * head on: the elevation a driver sees. See docs/illinois-supports.md for the
 * sheet behind each preset. Dimensions are in feet (1 rem = 12 in); member
 * sizes scale with Post Thickness. Registers with the FDOT renderer.
 */
(()=>{const t=window.SignMakerFDOTSupports;if(!t?.register)return;const inch=t=>t/12,e="IDOT",r="Illinois Tollway",sides=(t,e,r,o,a)=>["Left","Right"].map(n=>[`${t}${n}`,e,r,n,o,{...a,side:n.toLowerCase()}]),truss=(t,e)=>({trussSettings:!0,trussDepth:t,trussPanelLength:e,tones:!0}),o=[
// IDOT: four-chord aluminum box truss, X-braced in every bay (front and back
// vertical diagonals alternate), verticals only at the ends of each unit.
["IDOTSpanAluminum","Span, aluminum truss","OS-A-1 / OS-A-2 / OS-A-6","Overhead","ilBox",{...truss(4.5,5),group:e,span:"bridge",bracing:"x",verticals:"units",unitPanels:6,support:"idotFrame"}],...sides("IDOTCantileverAluminum","Cantilever, aluminum truss","OSC-A-1 / OSC-A-2 / OSC-A-5","ilBox",{...truss(5.5,4.5),group:e,span:"cantilever",bracing:"x",verticals:"units",unitPanels:99,support:"post",post:24}),...sides("IDOTCantileverSteel","Cantilever, steel truss","OSC-S-1 / OSC-S-2 / OSC-S-5","ilBox",{...truss(5.5,4.5),group:e,span:"cantilever",bracing:"x",verticals:"units",unitPanels:99,support:"post",post:24}),["IDOTMonotube","Monotube","MONOTUBE-1","Overhead","ilMonotube",{group:e,arms:1}],["IDOTMonotubeDual","Dual monotube","DUALTUBE-1","Overhead","ilMonotube",{group:e,arms:2}],
// Illinois Tollway (Standard Drawings, Section F, 2026).
["TollwaySpanAluminum","Span, aluminum truss","F1-16","Overhead","ilTriChord",{...truss(6,12),group:r}],["TollwaySpanSteel","Span, steel truss (DMS)","F17-11","Overhead","ilBox",{...truss(7,5),group:r,span:"bridge",bracing:"x",verticals:"all",unitPanels:8,flanges:!0,support:"post",post:24}],...sides("TollwayCantilever","Cantilever","F4-16","ilBox",{...truss(7,6),group:r,span:"cantilever",bracing:"alternate",verticals:"all",square:!0,support:"post",post:24}),["TollwayButterfly","Butterfly (DMS)","F14-09","Center","ilBox",{...truss(7,5),group:r,span:"butterfly",bracing:"x",verticals:"units",unitPanels:99,square:!0,flanges:!0,support:"post",post:24}],["TollwayMonotubeMainline","Monotube frame, mainline","F13-11","Overhead","ilFrame",{group:r,member:18,overhang:2.5,lane:12}],["TollwayMonotubeRamp","Monotube frame, AET ramp","F21-01","Overhead","ilFrame",{group:r,member:12.75,boxes:!0,lane:14}],["TollwayMonotubeRampBarrier","Monotube frame, AET ramp on barrier","F22-01","Overhead","ilFrame",{group:r,member:12.75,boxes:!0,lane:14,barrier:!0}]];
/* ---------- Presets ---------- */
/* ---------- Shared drawing pieces ---------- */
function context(t){const{rect:e,dark:r,mid:o,light:a,t:n,bottom:s}=t,l=Math.min(2.5,Math.max(.08,n)),plate=(t,o,a,n,s="url(#metalHorizontal)")=>e(t-a/2,o,a,n,s,`stroke="${r}" stroke-width="0.025"`),nut=(t,o)=>e(t-.07,o-.1,.14,.1,r,`stroke="${a}" stroke-width="0.015"`);return{...t,s:l,plate,nut,anchorBase:(t,r,a=s,n=!0)=>{n&&e(t-1.1*r,a-.05,2.2*r,.6,"url(#concrete)",'rx="0.06"'),plate(t,a-inch(2),r+.7,inch(2));for(const n of[-1,1])for(const s of[.12,.3]){const l=t+n*(r/2+s);e(l-.035,a-inch(5),.07,inch(3),o),nut(l,a-inch(2))}},wideFlangeEnd:(t,o,a,n)=>{const s=Math.max(.03,inch(.3)*l),i=Math.max(.03,inch(.45)*l);e(t-n/2,o,n,i,"url(#plate-near)",`stroke="${r}" stroke-width="0.015"`),e(t-s/2,o+i,s,a-2*i,"url(#plate-near)",`stroke="${r}" stroke-width="0.015"`),e(t-n/2,o+a-i,n,i,"url(#plate-near)",`stroke="${r}" stroke-width="0.015"`)},pole:(e,o,a,n,s=n)=>{t.path(`M${t.n(e-n/2)} ${t.n(a)} L${t.n(e-s/2)} ${t.n(o)} H${t.n(e+s/2)} L${t.n(e+n/2)} ${t.n(a)} Z`,"url(#metal)",r,.03)}}}
// Equal panels between two points (IDOT: "Panel spacing shall be uniform").
function equalPoints(t,e,r,o=1){const a=Math.max(o,Math.round(Math.abs(e-t)/r));return Array.from({length:a+1},(r,o)=>t+(e-t)*o/a)}
/* ---------- Box trusses ---------- */
// Front face nearest, back face behind it. With "x" bracing the front and back
// vertical diagonals slope opposite ways in each bay and alternate bay to bay,
// so every bay reads as an X (OS-A-2, OSC-S-2, F14-09, F17-11). "alternate"
// is a single diagonal per bay with verticals at every panel point (F4-16).
function drawBox(t,e,r,o,{chord:a,web:n,unitPanels:s,verticals:l,flanges:i,square:u}){const{member:p,tones:c,rect:m,plate:f,n:h,parts:d}=t,g=u?"angle":"pipe",x=e.length-1,$=new Set([0,x]);if("units"===l)for(let t=s;t<x;t+=s)$.add(t);if("all"===l)for(let t=0;t<=x;t++)$.add(t);for(let a=0;a<x;a++){const s=e[a],l=e[a+1],i=a%2==0;"x"===t.support.bracing&&p(s,i?o:r,l,i?r:o,.85*n,c.far,g),p(s,i?r:o,l,i?o:r,n,c.near,g)}for(const t of $){const u=e[t];if(p(u,r,u,o,n,c.near,g),i&&t>0&&t<x&&("all"!==l||t%s===0))for(const t of[r,o])f(u,t-1.1*a,inch(2.5),2.2*a,"url(#metal)")}for(const t of[r,o])p(Math.min(e[0],e[x]),t,Math.max(e[0],e[x]),t,a,c.near,g);
// Gusset bolts at the near-face nodes.
for(const t of e)for(const e of[r,o])d.push(`<circle cx="${h(t)}" cy="${h(e)}" r="${h(Math.max(.03,.18*a))}" fill="${c.near.lo}"/>`);return{top:r,lower:o}}
// OS-A-6: a 10" pipe frame. Its two legs lean together along the road, so the
// driver sees one leg; a W8x28 (seen end-on) carries the lower chord 4" below
// it and U-bolts clamp both chords. The leg tops out 7 1/2" above the upper chord.
function idotFrameLeg(t,e,r,o,a){const{rect:n,dark:s,s:l,plate:i,wideFlangeEnd:u,anchorBase:p,pole:c,bottom:m}=t,f=inch(10.75)*l,h=r-inch(7.5);c(e,h,m,f),i(e,h-inch(.25),f+inch(1),inch(.25));for(const t of[r,o])n(e-f/2-inch(.75),t-inch(3),f+inch(1.5),inch(6),"url(#metalHorizontal)",`stroke="${s}" stroke-width="0.02" rx="0.04"`);u(e,o+a/2+inch(4),inch(8)*l,inch(6.5)*l);for(const t of[r+1,m-1.25])n(e-inch(2.25),t,inch(4.5),inch(6.5),s,'rx="0.05"');p(e,f)}
// A single round steel post (IDOT OSC: 16" or 24"; Tollway F4/F14/F17: 24"),
// capped at the top chord, with the chord collars seen edge-on.
function roundPost(t,e,r,o,a){const{rect:n,dark:s,s:l,plate:i,anchorBase:u,pole:p,bottom:c}=t,m=inch(t.support.post)*l,f=r-a/2-inch(3);p(e,f,c,m),i(e,f-inch(.75),m+inch(2),inch(.75));for(const t of[r,o])i(e,t-a/2-inch(1),m+inch(10),inch(1)),i(e,t+a/2,m+inch(10),inch(1));n(e-.15*m,c-2,.3*m,.55,s,'rx="0.06"'),u(e,m)}
/* ---------- Tollway tri-chord span (F1-16) ---------- */
// Two front chords and a rear chord at mid-depth (section A-A). Front
// diagonals zigzag with no verticals; the rear diagonals in the inclined faces
// show through between them. Segments meet at flat-face splice flanges, and
// each end bears on a twin HSS column support (seen as one column) on W8x28s.
t.register(o,{ilBox:{frontView:!0,tones:!0,render:function renderBox(t){const e=context(t),{support:r,left:o,right:a,px:n,pw:s,mountCenter:l,w:i,s:u}=e,p=e.truss.depth,c=e.truss.panelLength,m=Math.max(1.15+("bridge"===r.span?0:.6),l-p/2),f=m+p,h=Math.max(.12,inch(r.square?6:6.5)*u),d=n,g=n+s,x={chord:h,web:Math.max(.07,inch(2.5)*u),unitPanels:r.unitPanels||99,verticals:r.verticals,flanges:r.flanges,square:r.square};let $;if(e.parts.push(`<g data-illinois-part="truss" data-depth="${e.n(p)}">`),"bridge"===r.span)
// Chords run about 9 1/2" past each support centerline (OS-A-2).
$=[o,a],drawBox(e,equalPoints(o-.8,a+.8,c,2),m,f,x);else if("butterfly"===r.span){
// Unit 1 and unit 2 are unequal; the post stands where they meet (F14-09).
const t=d+.62*s;$=[t];const r=1.75;drawBox(e,equalPoints(Math.max(.3,d-.4),t-r,c),m,f,x),drawBox(e,equalPoints(t+r,Math.min(i-.3,g+.4),c),m,f,x),
// Short stub between the post and each unit, with its own verticals.
e.member(t-r,m,t+r,m,h,e.tones.near,"angle"),e.member(t-r,f,t+r,f,h,e.tones.near,"angle")}else{const t="left"===r.side?o:a,n="left"===r.side?Math.min(i-.3,g+.4):Math.max(.3,d-.4);$=[t],drawBox(e,equalPoints(t+(t<n?-1:1)*(inch(e.support.post)*u/2+inch(9)),n,c),m,f,x)}e.parts.push("</g>");for(const t of $)("idotFrame"===r.support?idotFrameLeg:roundPost)(e,t,m,f,h)}},ilTriChord:{frontView:!0,tones:!0,render:function renderTriChord(t){const e=context(t),{member:r,tones:o,plate:a,left:n,right:s,mountCenter:l,s:i,n:u,parts:p}=e,c=e.truss.depth,m=e.truss.panelLength,f=Math.max(1.6,l-c/2),h=f+c,d=(f+h)/2,g=Math.max(.14,inch(7)*i),x=Math.max(.08,inch(3.5)*i),$=n-inch(8),M=s+inch(8),b=equalPoints(n+3.5,s-3.5,m,2);p.push(`<g data-illinois-part="tri-chord" data-depth="${u(c)}">`),r($,d,M,d,.9*g,o.far,"pipe");for(let t=0;t<b.length-1;t++){const e=b[t],a=b[t+1],n=(e+a)/2;for(const t of[f,h])r(e,d,n,t,.85*x,o.middle,"pipe"),r(n,t,a,d,.85*x,o.middle,"pipe")}
// Front face: a zigzag from the end supports through every panel and half panel.
const w=[n,...b.flatMap((t,e)=>e<b.length-1?[t,(t+b[e+1])/2]:[t]),s];for(let t=0;t<w.length-1;t++)r(w[t],t%2?f:h,w[t+1],t%2?h:f,x,o.near,"pipe");for(const t of[f,h])r($,t,M,t,g,o.near,"pipe");
// End, middle and end segments joined by splice flanges (Table A: 13"-20 1/2").
const k=Math.max(2,Math.ceil((s-n)/50));for(let t=1;t<k;t++){const e=n+(s-n)*t/k;for(const t of[f,h,d])a(e,t-inch(8),inch(1.5),inch(16),"url(#metal)")}for(const t of[$,M])for(const r of[f,h])a(t,r-.6*g,inch(.75),1.2*g,e.dark);p.push("</g>");for(const t of[n,s]){const r=inch(14)*i,o=f-inch(14);e.pole(t,o,e.bottom,r),a(t,o-inch(.75),r+inch(1),inch(.75));for(const r of[f,h])e.wideFlangeEnd(t,r+g/2+inch(1),inch(8)*i,inch(6.5)*i);e.rect(t-.15*r,e.bottom-2,.3*r,.55,e.dark,'rx="0.06"'),e.anchorBase(t,r)}}
/* ---------- Tollway monotube frames (F13-11, F21-01, F22-01) ---------- */
// A portal of round HSS: two columns and a frame beam on top. The mainline beam
// runs 2'-6" past each column with its ends cut at 45 degrees; the AET ramp
// beam ends in junction boxes over the columns. Bolted field splices sit
// 1'-3" inside each column, with an optional one near midspan. Signs and
// tolling equipment hang below on 1'-0" brackets.
},ilFrame:{frontView:!0,tones:!0,render:function renderFrame(t){const e=context(t),{support:r,rect:o,path:a,plate:n,n:s,parts:l,dark:i,mid:u,light:p,left:c,right:m,faces:f,py:h,s:d,bottom:g}=e,x=Math.max(.35,inch(r.member)*d),$=f.length?Math.min(...f.map(t=>t.y)):h,M=Math.max(1.2,$-.9),b=r.barrier?g-2.67:g;if(r.barrier)
// Concrete barrier foundation under each column (F22-01).
for(const t of[c,m])a(`M${s(t-1.25)} ${s(g)} L${s(t-.6)} ${s(b)} H${s(t+.6)} L${s(t+1.25)} ${s(g)} Z`,"url(#concrete)","#aaa9a2",.03);for(const t of[c,m])e.pole(t,M,b,x),
// Base plate skirt (stainless mesh band) and hand hole.
o(t-x/2-inch(2),b-inch(6),x+inch(4),inch(4),u,`stroke="${i}" stroke-width="0.02"`),o(t-inch(2.25),b-1.5,inch(4.5),inch(6.5),i,'rx="0.05"'),e.anchorBase(t,x,b,!r.barrier);
// The beam end stays within the drawing beside the columns.
const w=Math.min(r.overhang??0,c-.3),k=c-(w||.6*x),v=m+(w||.6*x),O=M-x/2,S=M+x/2,B=w?x:0;if(a(`M${s(k+B)} ${s(O)} H${s(v-B)} L${s(v)} ${s(S)} H${s(k)} Z`,"url(#metalHorizontal)",i,.03),l.push(`<path d="M${s(k+B)} ${s(M-.12*x)} H${s(v-B)}" stroke="${p}" stroke-width="${s(.16*x)}" stroke-opacity="0.7"/>`),r.boxes)for(const t of[c,m])o(t-inch(9),O-inch(3),inch(18),inch(18)+.2*x,u,`stroke="${i}" stroke-width="0.03" rx="0.03"`);
// Bolted field splices: flanges seen edge-on.
const T=[c+1.25+x/2,m-1.25-x/2];m-c>50&&T.push((c+m)/2);for(const t of T)n(t,M-x/2-inch(3),inch(3),x+inch(6),"url(#metal)");
// Equipment and sign brackets (1'-0" pipe stubs in pairs) at each lane.
for(let t=c+r.lane/2+1;t<m-1;t+=r.lane)for(const e of[-1.67,1.67])o(t+e-inch(2),S,inch(4),1,"url(#metal)",`stroke="${i}" stroke-width="0.02"`);l.push(`<g data-illinois-part="frame" data-member="${s(x)}"></g>`)}
/* ---------- IDOT monotubes (MONOTUBE-1, DUALTUBE-1) ---------- */
// Tapered arms pinned and clamped to mast-arm poles; the poles rise 1'-0"
// above the top arm under a removable cap. The dual structure carries two
// arms at least 3'-0" apart with the signs centered on them.
},ilMonotube:{frontView:!0,tones:!0,render:function renderMonotube(t){const e=context(t),{support:r,rect:o,n:a,parts:n,dark:s,mid:l,left:i,right:u,faces:p,mountCenter:c,s:m,bottom:f,plate:h}=e,d=p.length?p.map(t=>t.h):[e.ph],g=2===r.arms?Math.max(1.5,.3*Math.max(...d)):0,x=2===r.arms?[c-g,c+g]:[c],$=x[0]-1,M=Math.max(.5,inch(16)*m),b=Math.max(.4,inch(11)*m);for(const t of[i,u])e.pole(t,$,f,M,b),o(t-b/2-inch(.5),$-inch(2),b+inch(1),inch(2),l,`stroke="${s}" stroke-width="0.02" rx="0.03"`),o(t-inch(2.25),f-1.5-inch(6.5),inch(4.5),inch(6.5),s,'rx="0.05"'),e.anchorBase(t,M);const w=(i+u)/2;for(const t of x){const r=Math.max(.35,inch(10)*m),l=Math.max(.25,inch(7)*m);for(const[o,n]of[[i,1],[u,-1]]){const i=o+n*b/2,u=w;e.path(`M${a(i)} ${a(t-r/2)} L${a(u)} ${a(t-l/2)} V${a(t+l/2)} L${a(i)} ${a(t+r/2)} Z`,"url(#metalHorizontal)",s,.03)}
// Center splice sleeve and the clamped pin connections at each pole.
h(w,t-l/2-inch(1),inch(10),l+inch(2),"url(#metal)");for(const e of[i,u])o(e-b/2-inch(2),t-inch(9),b+inch(4),inch(18),"url(#metal)",`stroke="${s}" stroke-width="0.025" rx="0.04"`),n.push(`<circle cx="${a(e)}" cy="${a(t)}" r="${a(inch(1.5))}" fill="${s}"/>`)}n.push(`<g data-illinois-part="monotube" data-arms="${x.length}"></g>`)}}})})();
