/** 2.5D office base styles and shared tokens. Console modules export their own CSS. */
export const OFFICE_CSS = `
.wp-office-scene{color-scheme:inherit;container-type:inline-size;width:100%;height:100%;overflow:auto;box-sizing:border-box;padding:12px;display:block;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.wp-office-titlebar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0;max-width:1330px;margin:1px auto 13px}
.wp-office-heading{min-width:0}
.wp-office-heading h1{font-size:clamp(17px,3.75cqi,24px);font-weight:660;line-height:1.24;margin:0;letter-spacing:normal}
.wp-office-heading p{font-size:12px;line-height:1.45;margin:4px 0 0;color:var(--dsw-alias-label-secondary)}
.wp-office-actions{display:flex;align-items:center;gap:7px;flex:none}
.wp-office-expand{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:5px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.wp-office-expand:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.wp-office-layout{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:14px;max-width:1330px;margin:0 auto}
.wp-office-room{width:100%;max-width:var(--wp-room-width);min-width:0;margin:0 auto}
.wp-duty-column{display:flex;flex-direction:column;gap:11px;min-width:0;width:100%;max-width:620px;margin:0 auto}
.wp-office-scene .wp-duty-column>:is(.wp-roster,.wp-activity,.wp-detail-card,.wp-office-console-head){width:100%;max-width:none;min-width:0;box-sizing:border-box;margin:0}
.wp-office-notices{display:grid;gap:6px;min-width:0}
.wp-office-waiting{display:grid;gap:7px;min-width:0;padding:9px 10px;border:1px solid var(--dsw-alias-state-warn-primary);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.wp-office-waiting-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.wp-office-waiting-agent{display:grid;gap:2px;min-width:0;font-size:12px;line-height:1.3;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.wp-office-waiting-agent strong{font-weight:600}
.wp-office-waiting-agent span{color:var(--dsw-alias-label-secondary);font-size:12px;text-wrap:pretty}
.wp-office-notices [role="status"]{flex-wrap:wrap;overflow-wrap:anywhere}
.wp-office-notices .wp-session-button{flex:none}
.wp-office-console-head h2{font-size:14px;font-weight:650;margin:0 0 1px;color:var(--dsw-alias-label-primary)}
.wp-room-sign{position:absolute;z-index:95;display:block;white-space:nowrap;color:#f8e5c9;font-weight:640;letter-spacing:.045em;line-height:1.05;text-shadow:0 1px 2px #141716;pointer-events:none}
.wp-stage-host[data-room="front"] .wp-stage-frame{border-radius:10px;box-shadow:none;background:#292c2b}
.wp-actor-nameplate{position:absolute;z-index:92;display:flex;align-items:center;box-sizing:border-box;gap:4px;padding:1px 5px;border:1px solid #81745f;border-radius:4px;background:#303835;color:#f8e8ce;font-size:11px;font-weight:600;line-height:13px;white-space:nowrap;pointer-events:none;box-shadow:0 1px 3px #181c1b80}
.wp-actor-nameplate[data-waiting="true"]{border-color:#d69a60}
.wp-actor-nameplate-row{display:inline-flex;align-items:center;gap:4px;max-width:100%}
.wp-actor-nameplate[data-two-line="true"]{flex-direction:column;align-items:flex-start;justify-content:center;gap:1px;padding:2px 6px;line-height:12px}
.wp-actor-nameplate-action{max-width:100%;overflow:hidden;text-overflow:ellipsis;font-size:10px;font-weight:500;color:#c9d6cf}
.wp-actor-nameplate .wp-actor-state{background:#a9c9b5}
.wp-actor-nameplate[data-waiting="true"] .wp-actor-state{background:#efad69}
.wp-world-item:has(.wp-actor-button:is(:focus-visible,:hover,[data-selected="true"]))>.wp-actor-nameplate{border-color:#fae3b9}
.wp-actor-label[data-nameplate-hit]{padding:0;border-radius:4px;opacity:0}
.wp-room-queue{white-space:nowrap}
.wp-room-key{display:flex;justify-content:space-evenly;align-items:center;flex-wrap:wrap;gap:4px 10px;margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.wp-office-scene .wp-roster-list{max-height:clamp(138px,28vh,212px);overflow-y:auto;padding:4px;scroll-padding-block:4px;scrollbar-gutter:stable}
.wp-office-scene .wp-roster-item{flex:none}
.wp-office-scene .wp-activity:has(.wp-activity-empty){display:flex;flex-flow:row wrap;align-items:center;gap:4px 8px}
.wp-office-scene .wp-activity:has(.wp-activity-empty) .wp-activity-hint{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.wp-office-scene .wp-activity-empty{margin-inline-start:auto}
@container (max-width:460px){
  .wp-office-titlebar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;margin-bottom:10px}
  .wp-office-heading{display:contents}
  .wp-office-heading p{grid-column:1/-1;grid-row:2;margin:0;text-wrap:balance;word-break:keep-all}
  .wp-office-actions{grid-column:2;grid-row:1}
}
@container (max-width:740px){
  .wp-actor-nameplate{justify-content:center;padding-inline:3px;font-size:10px}
  .wp-actor-nameplate .wp-actor-state{display:none}
}
@container (min-width:1232px){
  .wp-office-layout{grid-template-columns:940px minmax(0,1fr);gap:20px}
  .wp-duty-column{margin:0;max-width:none;padding:0 0 0 15px;border-left:1px solid var(--dsw-alias-border-l2);box-sizing:border-box}
  .wp-duty-column .wp-duty-bar{padding:11px 8px}
  .wp-duty-column .wp-duty-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;gap:6px}
  .wp-duty-column .wp-duty-stat{display:grid;justify-items:start;gap:3px;padding-inline:3px}
  .wp-duty-column .wp-duty-stat-label{white-space:normal;font-size:11px;line-height:1.25}
  .wp-duty-column .wp-duty-stat-value{font-size:21px;line-height:1.2}
  .wp-duty-column .wp-office-waiting{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 7%,var(--dsw-alias-bg-layer-1))}
  .wp-duty-column .wp-roster-list{max-height:clamp(138px,23vh,196px)}
}
@container (min-width:700px) and (max-width:1231.98px){
  .wp-office-titlebar{max-width:940px}
  .wp-office-layout .wp-duty-column{display:grid;max-width:940px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:12px 18px}
  .wp-duty-column>.wp-office-console-head,.wp-duty-column>.wp-detail-card{grid-column:1/-1}
  .wp-duty-column>.wp-roster{grid-column:1}
}
.wp-office-layout .wp-office-notices [aria-label] span{overflow-wrap:anywhere}
.wp-touch-pad{display:none}
@media(pointer:coarse){
  .wp-touch-pad{display:block;position:absolute;z-index:0;pointer-events:auto;touch-action:manipulation}
  .wp-office-expand,.wp-office-notices .wp-session-button{min-height:44px!important}
}
.wp-office-scene:focus,.wp-detail-card:focus{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-stage-host{position:relative;width:100%;aspect-ratio:var(--wp-room-ratio);margin:0 auto}
.wp-stage-frame{position:absolute;inset:0;border-radius:20px;overflow:hidden;background:linear-gradient(155deg,#fbf6ef 0%,#f2e7da 55%,#e9dccb 100%);box-shadow:0 16px 38px rgba(86,59,37,.14),0 2px 6px rgba(86,59,37,.08)}
.wp-stage-frame::after{content:'';position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(130,101,74,.18);pointer-events:none}
.wp-stage-art{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;user-select:none}
.wp-backdrop-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.wp-stage-layer{position:absolute;inset:0;pointer-events:none}
.wp-world-item{position:absolute;inset:0;pointer-events:none}
.wp-desk-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.wp-chair{position:absolute;overflow:hidden;pointer-events:none;user-select:none}
.wp-screen{position:absolute;overflow:hidden;pointer-events:none;user-select:none}
.wp-screen-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0 0}
.wp-screen-card{display:flex;align-items:center;gap:8px;min-width:0;width:100%;padding:5px 6px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
.wp-screen-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-screen-card-screen{flex:none;width:76px;height:41px;border-radius:4px;overflow:hidden}
.wp-screen-card-screen svg{display:block;width:100%;height:100%}
.wp-screen-card-text{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12px;line-height:16px}
.wp-screen-card-text strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wp-screen-card-text span{color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wp-screen svg{display:block;width:100%;height:100%}
.wp-chair-art{position:absolute;display:block;max-width:none;pointer-events:none;user-select:none}
.wp-zone-chip{position:absolute;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:rgba(255,251,246,.86);border:1px solid rgba(120,90,62,.13);box-shadow:0 2px 8px rgba(72,49,31,.08);color:#6d5846;font-size:11px;font-weight:600;line-height:16px;letter-spacing:.02em;white-space:nowrap;pointer-events:none;transform:translateY(-50%)}
.wp-zone-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.wp-actor-button{position:absolute;background:transparent;border:0;padding:0;margin:0;border-radius:40% 40% 25% 25% / 25% 25% 12% 12%;cursor:pointer;font:inherit;color:inherit;pointer-events:auto;-webkit-tap-highlight-color:transparent}
.wp-actor-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-actor-button:hover .wp-actor-visual,.wp-actor-button[data-selected=true] .wp-actor-visual{filter:drop-shadow(0 6px 8px rgba(86,55,34,.28)) brightness(1.03)}
.wp-actor-button[data-selected=true]{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:1px;background:rgba(255,255,255,.16)}
.wp-actor-visual{position:absolute;left:50%;width:0;height:0;transform-origin:0 0;pointer-events:none;transition:filter 160ms ease}
.wp-actor-travel{position:absolute;left:0;bottom:0;width:0;height:0;transform-origin:0 0;animation-play-state:var(--wp-play,running)}
.wp-actor-travel[data-wait-badge]::after{content:'';position:absolute;left:18px;bottom:77px;width:20px;height:20px;border-radius:50%;pointer-events:auto}
.wp-actor-art{position:absolute;bottom:0;object-fit:contain;object-position:center bottom;display:block;pointer-events:none;user-select:none;transform-origin:50% 94%}
.wp-actor-art[data-motion="think"]{animation:wp-painted-think 2.8s ease-in-out infinite}
.wp-actor-art[data-motion="read"]{animation:wp-painted-read 3.4s ease-in-out infinite}
.wp-actor-art[data-motion="write"]{animation:wp-painted-type 1.35s ease-in-out infinite}
.wp-actor-art[data-motion="terminal"]{animation:wp-painted-type 1s ease-in-out infinite}
.wp-actor-art[data-motion="net"]{animation:wp-painted-scan 2.6s ease-in-out infinite}
.wp-actor-art[data-motion="work"]{animation:wp-painted-work 1.9s ease-in-out infinite}
.wp-actor-art[data-motion="wait"]{animation:wp-painted-wait 2.5s ease-in-out infinite}
.wp-actor-label{position:absolute;display:inline-flex;align-items:center;box-sizing:border-box;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(255,252,247,.94);border:1px solid rgba(108,80,56,.14);box-shadow:0 2px 7px rgba(66,44,28,.13);color:#4f3c2e;font-size:11px;font-weight:600;line-height:16px;white-space:nowrap;pointer-events:auto}
.wp-actor-label-text{overflow:hidden;text-overflow:ellipsis}
.wp-actor-state{width:6px;height:6px;border-radius:50%;flex:none}
.wp-clay{position:absolute;left:-44px;bottom:0;display:block;width:88px;height:112px;pointer-events:none;filter:drop-shadow(0 4px 5px rgba(80,52,32,.16))}
.wp-clay-shadow{position:absolute;left:13px;bottom:-2px;width:62px;height:16px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(74,50,32,.32),rgba(74,50,32,0) 70%);z-index:0}
.wp-clay-body{position:absolute;left:18px;bottom:8px;width:52px;height:58px;border-radius:48% 48% 42% 42% / 42% 42% 58% 58%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 58%,var(--wp-fur-dark));box-shadow:inset -5px -7px 10px rgba(50,30,18,.15),inset 4px 4px 8px rgba(255,255,255,.22);z-index:1}
.wp-clay-belly{position:absolute;left:15px;bottom:7px;width:22px;height:31px;border-radius:50%;background:var(--wp-belly);opacity:.88}
.wp-clay-head{position:absolute;left:7px;bottom:48px;width:74px;height:58px;border-radius:50% 50% 46% 46% / 52% 52% 48% 48%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 65%,var(--wp-fur-dark));box-shadow:inset -6px -8px 10px rgba(50,30,18,.12),inset 4px 4px 8px rgba(255,255,255,.26);z-index:2}
.wp-clay-ear{position:absolute;top:-5px;width:20px;height:22px;border-radius:50%;background:var(--wp-fur-dark);box-shadow:inset 0 2px 4px rgba(255,255,255,.2)}
.wp-clay-ear-a{left:6px}.wp-clay-ear-b{right:6px}
.wp-clay-eye{position:absolute;top:26px;width:6px;height:8px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 14%,var(--wp-ink) 20%);z-index:2;animation:wp-blink 5.6s ease-in-out infinite}
.wp-clay-eye-a{left:18px}.wp-clay-eye-b{right:18px}
.wp-clay-muzzle{position:absolute;left:22px;bottom:8px;width:30px;height:19px;border-radius:50%;background:var(--wp-belly);opacity:.96;z-index:1}
.wp-clay-nose{position:absolute;left:10px;top:4px;width:10px;height:6px;border-radius:50%;background:var(--wp-ink);opacity:.82}
.wp-clay-cheek{position:absolute;bottom:17px;width:10px;height:6px;border-radius:50%;background:rgba(226,112,92,.36);z-index:2}
.wp-clay-cheek-a{left:6px}.wp-clay-cheek-b{right:6px}
.wp-clay-scarf{position:absolute;left:15px;bottom:44px;width:58px;height:13px;border-radius:8px;background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 40%),var(--wp-accent);box-shadow:inset 0 -3px 4px rgba(65,28,20,.2),0 2px 3px rgba(65,38,22,.18);z-index:3}
.wp-clay-scarf::after{content:'';position:absolute;right:5px;bottom:-10px;width:10px;height:16px;border-radius:4px;background:var(--wp-accent);transform:rotate(-8deg);box-shadow:inset -2px -2px 3px rgba(65,28,20,.18)}
.wp-clay-paw{position:absolute;bottom:24px;width:15px;height:11px;border-radius:50%;background:var(--wp-fur-dark);z-index:3}
.wp-clay-paw-a{left:12px}.wp-clay-paw-b{right:12px}
.wp-clay-prop{display:none;position:absolute;left:19px;bottom:31px;width:50px;height:26px;border-radius:6px;border:2px solid #d9c2a8;background:linear-gradient(90deg,#fff9ee 0 48%,#d9c8b4 49% 51%,#fff9ee 52% 100%);box-shadow:0 3px 5px rgba(70,45,25,.16);z-index:4;transform:rotate(-2deg)}
.wp-clay-bubble{display:none;position:absolute;right:-2px;top:-6px;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:12px;border:2px solid #fff8ef;background:#ee8a3c;color:#fff;font-size:14px;font-weight:800;line-height:18px;text-align:center;box-shadow:0 3px 6px rgba(84,45,20,.22);z-index:5}
.wp-clay[data-species="fox"] .wp-clay-ear{border-radius:5px 70% 5px 70%;transform:rotate(42deg);top:-2px;width:22px;height:24px}
.wp-clay[data-species="owl"] .wp-clay-ear{width:24px;height:24px;top:-7px}
.wp-clay[data-species="frog"] .wp-clay-ear{width:16px;height:16px;top:-5px;background:var(--wp-fur)}
.wp-clay[data-species="duck"] .wp-clay-ear{width:14px;height:14px;top:0}
.wp-clay[data-action="think"] .wp-clay-head{animation:wp-think 2.4s ease-in-out infinite}
.wp-clay[data-action="think"] .wp-clay-bubble{display:block;background:#fffaf0;color:#8a6a52;border-color:#ead8c4;animation:wp-bubble 2.2s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-bubble{display:block;animation:wp-bubble 1.25s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-head{animation:wp-wait-head 1.6s ease-in-out infinite}
.wp-clay[data-action="read"] .wp-clay-prop{display:block}
.wp-clay[data-action="read"] .wp-clay-head{animation:wp-read 2.8s ease-in-out infinite}
.wp-clay[data-action="write"] .wp-clay-paw-a,.wp-clay[data-action="terminal"] .wp-clay-paw-a{animation:wp-type 360ms ease-in-out infinite alternate}
.wp-clay[data-action="write"] .wp-clay-paw-b,.wp-clay[data-action="terminal"] .wp-clay-paw-b{animation:wp-type 360ms ease-in-out 180ms infinite alternate}
.wp-clay[data-action="write"] .wp-clay-head,.wp-clay[data-action="terminal"] .wp-clay-head{animation:wp-nod 1.2s ease-in-out infinite}
.wp-clay[data-action="net"] .wp-clay-head{animation:wp-net 1.8s ease-in-out infinite}
.wp-clay[data-action="work"] .wp-clay-body{animation:wp-bob 1.8s ease-in-out infinite}
.wp-clay[data-action="cheer"] .wp-clay-head{animation:wp-cheer-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-head{animation:wp-fail-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-body{filter:saturate(.86)}
.wp-clay,.wp-clay *,.wp-actor-travel,.wp-actor-art[data-motion]{animation-play-state:var(--wp-play,running)}
.wp-door:hover,.wp-overflow-button:hover,.wp-session-button:hover,.wp-session-button:focus-visible,.wp-start-button:hover{background:var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-hover))!important}
.wp-door:focus-visible,.wp-overflow-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-door[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-hover))!important;color:var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary))!important}
.wp-session-button:hover{filter:brightness(.98)}
@keyframes wp-cheer{0%,100%{transform:translateY(0)}32%{transform:translateY(-13px)}58%{transform:translateY(2px) scaleY(.96)}78%{transform:translateY(-4px)}}
@keyframes wp-fail{0%,100%{transform:translateY(0) rotate(0)}42%{transform:translateY(5px) rotate(-2deg)}72%{transform:translateY(2px) rotate(1deg)}}
@keyframes wp-think{0%,100%{transform:rotate(0) translateY(0)}50%{transform:rotate(-3deg) translateY(-1px)}}
@keyframes wp-wait-head{0%,100%{transform:rotate(0)}50%{transform:rotate(3deg)}}
@keyframes wp-read{0%,100%{transform:translateY(0)}50%{transform:translateY(1.5px)}}
@keyframes wp-nod{0%,100%{transform:translateY(0)}50%{transform:translateY(1.6px)}}
@keyframes wp-type{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes wp-net{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
@keyframes wp-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes wp-bubble{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-2px) scale(1.06)}}
@keyframes wp-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}
@keyframes wp-cheer-head{0%,100%{transform:translateY(0) rotate(0)}45%{transform:translateY(-4px) rotate(3deg)}}
@keyframes wp-fail-head{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(4px) rotate(-4deg)}}
@keyframes wp-painted-think{44%,64%{transform:rotate(-3deg) scaleY(1.025)}}
@keyframes wp-painted-read{38%,58%{transform:rotate(1.8deg) scaleY(.975)}76%{transform:rotate(-.8deg)}}
@keyframes wp-painted-type{28%,76%{transform:scale(1.025,.974)}50%{transform:translateY(-1px)}}
@keyframes wp-painted-scan{28%{transform:rotate(3.4deg)}68%{transform:rotate(-2.8deg)}}
@keyframes wp-painted-work{50%{transform:scale(.985,1.035)}}
@keyframes wp-painted-wait{20%,42%{transform:rotate(-2deg)}32%{transform:rotate(2deg)}}
@media(pointer:coarse){.wp-door{min-width:44px!important;min-height:44px!important}}
@media(prefers-reduced-motion:reduce){.wp-clay,.wp-clay *,.wp-actor-travel,.wp-actor-art[data-motion]{animation:none!important}.wp-actor-visual{transition:none!important}.wp-door{transition:none!important}}

.wp-stage-foreground{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;user-select:none;z-index:94}
.wp-zone-chip{z-index:96}
.wp-office-console-head{display:flex;flex-direction:column;gap:6px;min-width:0}
.wp-office-console-head .wp-duty-bar{min-width:0}
.wp-office-visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(forced-colors:active){.wp-stage-frame,.wp-stage-frame *,.wp-clay,.wp-clay *,.wp-actor-art,.wp-desk-art,.wp-chair-art,.wp-screen,.wp-zone-chip,.wp-stage-foreground{forced-color-adjust:none}}
`
